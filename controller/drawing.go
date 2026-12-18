package controller

import (
	"bytes"
	"image"
	"io"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

// PrepareDrawing runs after session-only UserAuth, before rate limiting and
// protocol selection. Never forward the dashboard credentials to a channel.
func PrepareDrawing(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap["SidebarModulesAdmin"]
	common.OptionMapRWMutex.RUnlock()
	var modules struct {
		Chat struct {
			Enabled *bool `json:"enabled"`
			Drawing *bool `json:"drawing"`
		} `json:"chat"`
	}
	if raw != "" && common.UnmarshalJsonStr(raw, &modules) == nil &&
		(modules.Chat.Enabled != nil && !*modules.Chat.Enabled || modules.Chat.Drawing != nil && !*modules.Chat.Drawing) {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Drawing is disabled"))
		c.Abort()
		return
	}

	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	group := c.DefaultQuery("group", userGroup)
	if !service.IsUserSelectableGroup(userGroup, group) && !(group == "auto" && service.GroupInUserUsableGroups(userGroup, group)) {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("This group is not available"))
		c.Abort()
		return
	}
	common.SetContextKey(c, constant.ContextKeyUsingGroup, group)
	// The existing per-group rate limiter and retry path read this field.
	common.SetContextKey(c, constant.ContextKeyTokenGroup, group)
	c.Set("token_name", "Drawing")
	if c.Request.Method == http.MethodGet {
		c.Next()
		return
	}

	fields, valid := drawingFields(c)
	if !valid {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid drawing request or reference image"))
		c.Abort()
		return
	}
	if !slices.Contains(drawingModels(c), fields["model"]) {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("This image model is not available in the selected group"))
		c.Abort()
		return
	}

	// The protocol registry, request filters and adaptors expect /v1 paths.
	// Keep only the content header and never relay console-only query fields.
	contentType := c.Request.Header.Get("Content-Type")
	c.Request.Header = http.Header{"Content-Type": {contentType}}
	c.Request.URL.Path = common.NormalizeRelayPath(c.FullPath())
	c.Request.URL.RawPath = ""
	c.Request.URL.RawQuery = ""
	c.Request.RequestURI = c.Request.URL.Path
	c.Next()
}

func DrawingModels(c *gin.Context) {
	common.ApiSuccess(c, drawingModels(c))
}

func drawingModels(c *gin.Context) []string {
	group := common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	groups := []string{group}
	if group == "auto" {
		groups = service.GetUserAutoGroup(common.GetContextKeyString(c, constant.ContextKeyUserGroup))
	}
	policy := requestModelListPolicy(c)
	names := make([]string, 0)
	for _, name := range service.GetGroupsEnabledModels(groups) {
		endpoints := model.GetModelSupportEndpointTypes(name)
		if !slices.Contains(endpoints, constant.EndpointTypeImageGeneration) && !(len(endpoints) == 0 && common.IsImageGenerationModel(name)) {
			continue
		}
		if policy.allows(name) {
			names = append(names, name)
		}
	}
	return names
}

// Only the console controls are accepted. In particular, never let passthrough
// parameters override the number of images, model, or operation.
func drawingFields(c *gin.Context) (map[string]string, bool) {
	fields := make(map[string]string)
	edit := c.FullPath() == "/pg/images/edits"
	if edit {
		if c.ContentType() != gin.MIMEMultipartPOSTForm {
			return nil, false
		}
		form, err := common.ParseMultipartFormReusable(c)
		if err != nil {
			return nil, false
		}
		defer form.RemoveAll()
		files := form.File["image"]
		if len(files) == 0 {
			files = form.File["image[]"]
		}
		if len(form.File) != 1 || len(files) < 1 || len(files) > 4 {
			return nil, false
		}
		for _, file := range files {
			if !validDrawingReference(file) {
				return nil, false
			}
		}
		for name, values := range form.Value {
			if len(values) != 1 {
				return nil, false
			}
			fields[name] = values[0]
		}
	} else {
		if c.ContentType() != gin.MIMEJSON || common.UnmarshalBodyReusable(c, &fields) != nil {
			return nil, false
		}
	}
	if strings.TrimSpace(fields["prompt"]) == "" || strings.TrimSpace(fields["model"]) == "" {
		return nil, false
	}
	for name, value := range fields {
		switch name {
		case "prompt", "model":
		case "quality":
			if !slices.Contains([]string{"auto", "low", "medium", "high"}, value) {
				return nil, false
			}
		case "size":
			if !slices.Contains([]string{"auto", "1024x1024", "1536x1024", "1024x1536"}, value) {
				return nil, false
			}
		default:
			return nil, false
		}
	}
	// Both relay validators default an omitted n to one. Canonicalize JSON
	// so duplicate keys cannot be interpreted differently by a passthrough.
	if !edit {
		body, err := common.Marshal(fields)
		if err != nil {
			return nil, false
		}
		common.CleanupBodyStorage(c)
		c.Request.Body = io.NopCloser(bytes.NewReader(body))
		c.Request.ContentLength = int64(len(body))
	}
	return fields, true
}

func validDrawingReference(file *multipart.FileHeader) bool {
	if file.Size <= 0 || file.Size > 20<<20 || strings.ContainsAny(file.Filename, "\r\n\"\\") {
		return false
	}
	reader, err := file.Open()
	if err != nil {
		return false
	}
	defer reader.Close()
	config, format, err := image.DecodeConfig(reader)
	if err != nil || config.Width <= 0 || config.Height <= 0 || config.Width > 40_000_000/config.Height {
		return false
	}
	ext := strings.ToLower(filepath.Ext(file.Filename))
	return format == "png" && ext == ".png" || format == "jpeg" && (ext == ".jpg" || ext == ".jpeg") || format == "webp" && ext == ".webp"
}

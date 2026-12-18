package router

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/plugins"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestListModelsSupportsOpenAIAndGeminiAuthentication(t *testing.T) {
	setupRelayRouterTestDB(t)

	user := model.User{
		Username: "models-user",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		Quota:    100,
	}
	require.NoError(t, model.DB.Create(&user).Error)
	require.NoError(t, model.DB.Create(&model.Token{
		UserId:         user.Id,
		Key:            "modelstestkey",
		Status:         common.TokenStatusEnabled,
		ExpiredTime:    -1,
		UnlimitedQuota: true,
	}).Error)

	engine := gin.New()
	SetRelayRouter(engine)

	tests := []struct {
		name           string
		path           string
		headerName     string
		expectedObject string
		expectedField  string
	}{
		{
			name:           "OpenAI bearer token",
			path:           "/v1/models",
			headerName:     "Authorization",
			expectedObject: "list",
			expectedField:  "data",
		},
		{
			name:          "Gemini API key header",
			path:          "/v1/models",
			headerName:    "x-goog-api-key",
			expectedField: "models",
		},
		{
			name:          "Gemini API key query",
			path:          "/v1/models?key=modelstestkey",
			expectedField: "models",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			request := httptest.NewRequest(http.MethodGet, test.path, nil)
			if test.headerName != "" {
				value := "modelstestkey"
				if test.headerName == "Authorization" {
					value = "Bearer " + value
				}
				request.Header.Set(test.headerName, value)
			}

			engine.ServeHTTP(recorder, request)

			require.Equal(t, http.StatusOK, recorder.Code)
			var payload map[string]any
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &payload))
			assert.Contains(t, payload, test.expectedField)
			assert.NotContains(t, payload, "error")
			if test.expectedObject != "" {
				assert.Equal(t, test.expectedObject, payload["object"])
			}
		})
	}
}

func TestGeminiRelayHandsLongRunningPredictionToPluginRoute(t *testing.T) {
	setupRelayRouterTestDB(t)
	require.NoError(t, i18n.Init())
	user := model.User{Username: "veo-user", Status: common.UserStatusEnabled, Group: "default", Quota: 100}
	require.NoError(t, model.DB.Create(&user).Error)
	require.NoError(t, model.DB.Create(&model.Token{UserId: user.Id, Key: "veotestkey", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}).Error)

	engine := gin.New()
	SetRelayRouter(engine)
	source, err := plugins.Source("google")
	require.NoError(t, err)
	registry := jsplugin.NewRegistry()
	_, err = registry.RegisterFactory(source, jsplugin.Options{Key: "google"})
	require.NoError(t, err)
	// The plugin route authenticates as in production, then names itself.
	handlers := func(generation *jsplugin.RoutingGeneration, group jsplugin.RouteGroup) []gin.HandlerFunc {
		production := productionPluginRouteHandlers(generation, group)
		return []gin.HandlerFunc{production[0], production[1], production[2], func(c *gin.Context) {
			c.String(http.StatusOK, "plugin %s for user %d", group.Bindings[0].Plugin.Meta.Key, c.GetInt("id"))
		}}
	}
	require.NoError(t, registry.SetGenerationPreparer(newPluginGenerationBuilder(engine.Routes(), nil, handlers).prepare))
	require.Empty(t, registry.RoutingErrors())
	previousRegistry := defaultPluginDispatcher.registry
	defaultPluginDispatcher.registry = registry
	t.Cleanup(func() { defaultPluginDispatcher.registry = previousRegistry })
	engine.NoRoute(defaultPluginDispatcher.dispatch)

	for _, testCase := range []struct {
		method   string
		path     string
		toPlugin bool
	}{
		{method: http.MethodPost, path: "/v1beta/models/veo-3.1-generate-preview:predictLongRunning", toPlugin: true},
		{method: http.MethodGet, path: "/v1beta/models/veo-3.1-generate-preview/operations/task_sample", toPlugin: true},
		{method: http.MethodPost, path: "/v1beta/models/gemini-2.5-flash:generateContent"},
	} {
		t.Run(testCase.path, func(t *testing.T) {
			request := httptest.NewRequest(testCase.method, testCase.path, strings.NewReader(`{}`))
			request.Header.Set("x-goog-api-key", "veotestkey")
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)

			if testCase.toPlugin {
				assert.Equal(t, fmt.Sprintf("plugin google for user %d", user.Id), recorder.Body.String())
				return
			}
			// The relay looks for a Gemini channel serving the model; there is none.
			assert.Equal(t, http.StatusNotFound, recorder.Code)
			assert.Contains(t, recorder.Body.String(), `"code":"model_not_found"`)
		})
	}
}

func TestDrawingWithDashboardSession(t *testing.T) {
	h := newRelayHarness(t)
	require.NoError(t, model.DB.AutoMigrate(&model.UserSession{}, &model.AuditLog{}))
	channel := h.newChannel(constant.ChannelTypeOpenAI, "local-test")
	channel.Models = "gpt-image-1,gpt-4o"
	channel.Group = "default,vip"
	h.install(t, channel)
	h.upstream.respond = func(w http.ResponseWriter, _ int, req capturedRequest) {
		w.Header().Set("Content-Type", "application/json")
		if strings.Contains(req.Body, "reject this prompt") {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = io.WriteString(w, `{"error":{"type":"invalid_request_error","message":"bad prompt"}}`)
			return
		}
		_, _ = io.WriteString(w, `{"data":[{"b64_json":"aW1hZ2U="}],"usage":{"input_tokens":500,"output_tokens":1000,"total_tokens":1500}}`)
	}
	login, err := service.CreateLoginSession(h.userID, "password", "127.0.0.1", "drawing test")
	require.NoError(t, err)
	send := func(t *testing.T, path, access, contentType, body string) (int, string) {
		t.Helper()
		method := http.MethodPost
		if body == "" {
			method = http.MethodGet
		}
		request, err := http.NewRequest(method, h.gateway.URL+"/pg/images/"+path, strings.NewReader(body))
		require.NoError(t, err)
		if access != "" {
			request.Header.Set("Authorization", "Bearer "+access)
		}
		request.Header.Set("Content-Type", contentType)
		response, err := http.DefaultClient.Do(request)
		require.NoError(t, err)
		defer response.Body.Close()
		data, err := io.ReadAll(response.Body)
		require.NoError(t, err)
		h.waitIdle(t)
		return response.StatusCode, string(data)
	}
	const request = `{"model":"gpt-image-1","prompt":"an island","size":"1024x1024","quality":"low"}`
	t.Run("admin can disable drawing including direct submissions", func(t *testing.T) {
		common.OptionMapRWMutex.Lock()
		previous := common.OptionMap
		common.OptionMap = map[string]string{"SidebarModulesAdmin": `{"chat":{"enabled":true,"drawing":false}}`}
		common.OptionMapRWMutex.Unlock()
		t.Cleanup(func() {
			common.OptionMapRWMutex.Lock()
			common.OptionMap = previous
			common.OptionMapRWMutex.Unlock()
		})
		status, _ := send(t, "generations", login.AccessToken, gin.MIMEJSON, request)
		assert.Equal(t, http.StatusForbidden, status)
		assert.Empty(t, h.upstream.captured())
	})
	t.Run("requires session and limits discovery to authorized image models", func(t *testing.T) {
		status, _ := send(t, "models", "", "", "")
		assert.Equal(t, http.StatusUnauthorized, status)
		status, _ = send(t, "models?group=private", login.AccessToken, "", "")
		assert.Equal(t, http.StatusForbidden, status)
		status, data := send(t, "models?group=default", login.AccessToken, "", "")
		require.Equal(t, http.StatusOK, status, data)
		assert.Contains(t, data, "gpt-image-1")
		assert.NotContains(t, data, "gpt-4o")
	})
	t.Run("rejects personal access tokens and revoked sessions before billing", func(t *testing.T) {
		suffix, err := common.GenerateRandomCharsKey(43)
		require.NoError(t, err)
		raw := model.AccessTokenPrefix + suffix
		token := model.UserAccessToken{Name: "test", TokenHash: model.AccessTokenFingerprint(raw), TokenHint: model.AccessTokenHint(raw)}
		require.NoError(t, token.SetScopes([]string{"profile:read"}))
		require.NoError(t, model.CreateUserAccessToken(h.userID, &token, service.AccessTokenMaxPerUser))
		status, _ := send(t, "generations", raw, gin.MIMEJSON, request)
		assert.Equal(t, http.StatusForbidden, status)
		session, err := service.CreateLoginSession(h.userID, "password", "127.0.0.1", "revoked")
		require.NoError(t, err)
		revoked, err := model.RevokeUserSession(h.userID, session.Session.SID, "logout")
		require.NoError(t, err)
		require.True(t, revoked)
		status, _ = send(t, "generations", session.AccessToken, gin.MIMEJSON, request)
		assert.Equal(t, http.StatusUnauthorized, status)
		assert.Empty(t, h.upstream.captured())
	})
	t.Run("rejects disallowed parameters and models before contacting the provider", func(t *testing.T) {
		for _, tc := range []struct {
			path, body string
			want       int
		}{
			{"generations?group=private", request, 403},
			{"generations", `{"model":"gpt-4o","prompt":"hello"}`, 403},
			{"generations", `{"model":"gpt-image-1","prompt":" "}`, 400},
			{"generations", `{"model":"gpt-image-1","prompt":"a","n":2}`, 400},
			{"generations", `{"model":"gpt-image-1","prompt":"a","parameters":{"n":3}}`, 400},
			{"edits", request, 400},
		} {
			status, _ := send(t, tc.path, login.AccessToken, gin.MIMEJSON, tc.body)
			assert.Equal(t, tc.want, status, tc.body)
		}
		assert.Empty(t, h.upstream.captured())
	})
	t.Run("charges the wallet and leaves API key quota untouched", func(t *testing.T) {
		status, data := send(t, "generations?group=default", login.AccessToken, gin.MIMEJSON, request)
		require.Equal(t, http.StatusOK, status, data)
		assert.Contains(t, data, "b64_json")
		calls := h.upstream.captured()
		require.Len(t, calls, 1)
		assert.Equal(t, "/v1/images/generations", calls[0].URL)
		assert.NotEqual(t, "Bearer "+login.AccessToken, calls[0].Header.Get("Authorization"))
		var log model.Log
		require.NoError(t, model.LOG_DB.Where("type = ?", model.LogTypeConsume).Last(&log).Error)
		assert.Equal(t, 0, log.TokenId)
		assert.Equal(t, "Drawing", log.TokenName)
		assert.Positive(t, log.Quota)
		quota, err := model.GetUserQuota(h.userID, true)
		require.NoError(t, err)
		assert.Equal(t, 100_000_000-log.Quota, quota)
		var token model.Token
		require.NoError(t, model.DB.First(&token, h.tokenID).Error)
		assert.Equal(t, 100_000_000, token.RemainQuota)

		ratios := ratio_setting.GroupRatio2JSONString()
		t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(ratios)) })
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":2}`))
		status, data = send(t, "generations?group=vip", login.AccessToken, gin.MIMEJSON, request)
		require.Equal(t, http.StatusOK, status, data)
		var vipLog model.Log
		require.NoError(t, model.LOG_DB.Where("type = ?", model.LogTypeConsume).Last(&vipLog).Error)
		assert.Equal(t, "vip", vipLog.Group)
		assert.Equal(t, 2*log.Quota, vipLog.Quota)
	})
	t.Run("validates references and edits with four images without any keys", func(t *testing.T) {
		require.NoError(t, model.DB.Delete(&model.Token{}, h.tokenID).Error)
		h.upstream.reset()
		for _, count := range []int{0, 1, 5, 4} {
			var body bytes.Buffer
			form := multipart.NewWriter(&body)
			require.NoError(t, form.WriteField("model", "gpt-image-1"))
			require.NoError(t, form.WriteField("prompt", "combine"))
			for range count {
				file, err := form.CreateFormFile("image[]", "ref.png")
				require.NoError(t, err)
				if count == 1 {
					_, err = io.WriteString(file, "not an image")
					require.NoError(t, err)
				} else {
					require.NoError(t, png.Encode(file, image.NewRGBA(image.Rect(0, 0, 2, 2))))
				}
			}
			require.NoError(t, form.Close())
			status, data := send(t, "edits", login.AccessToken, form.FormDataContentType(), body.String())
			if count != 4 {
				assert.Equal(t, http.StatusBadRequest, status)
				continue
			}
			require.Equal(t, http.StatusOK, status, data)
		}
		calls := h.upstream.captured()
		require.Len(t, calls, 1)
		assert.Equal(t, "/v1/images/edits", calls[0].URL)
		assert.Equal(t, 4, strings.Count(calls[0].Body, `name="image[]"`))
	})
	t.Run("refunds failed upstream request", func(t *testing.T) {
		before, err := model.GetUserQuota(h.userID, true)
		require.NoError(t, err)
		status, _ := send(t, "generations", login.AccessToken, gin.MIMEJSON, strings.Replace(request, "an island", "reject this prompt", 1))
		assert.Equal(t, http.StatusBadRequest, status)
		after, err := model.GetUserQuota(h.userID, true)
		require.NoError(t, err)
		assert.Equal(t, before, after)
	})
	t.Run("subscription-only never falls back to a funded wallet", func(t *testing.T) {
		h.upstream.reset()
		require.NoError(t, model.UpdateUserSetting(h.userID, dto.UserSetting{BillingPreference: "subscription_only"}))
		before, err := model.GetUserQuota(h.userID, true)
		require.NoError(t, err)
		require.Positive(t, before)
		status, data := send(t, "generations", login.AccessToken, gin.MIMEJSON, request)
		require.Equal(t, http.StatusForbidden, status, data)
		assert.Empty(t, h.upstream.captured())

		require.NoError(t, model.DB.AutoMigrate(&model.SubscriptionPlan{}))
		plan := &model.SubscriptionPlan{Title: "Studio"}
		require.NoError(t, model.DB.Create(plan).Error)
		now := common.GetTimestamp()
		sub := &model.UserSubscription{UserId: h.userID, PlanId: plan.Id, AmountTotal: 100_000_000, Status: "active", StartTime: now - 10, EndTime: now + 3600}
		require.NoError(t, model.DB.Create(sub).Error)
		status, data = send(t, "generations", login.AccessToken, gin.MIMEJSON, request)
		require.Equal(t, http.StatusOK, status, data)
		after, err := model.GetUserQuota(h.userID, true)
		require.NoError(t, err)
		assert.Equal(t, before, after)
		require.NoError(t, model.DB.First(sub, sub.Id).Error)
		var log model.Log
		require.NoError(t, model.LOG_DB.Where("type = ?", model.LogTypeConsume).Last(&log).Error)
		assert.Positive(t, log.Quota)
		assert.Equal(t, int64(log.Quota), sub.AmountUsed)
	})
}

func setupRelayRouterTestDB(t *testing.T) {
	t.Helper()

	gin.SetMode(gin.TestMode)
	originalIsMasterNode := common.IsMasterNode
	originalRedisEnabled := common.RedisEnabled
	originalSQLitePath := common.SQLitePath
	originalMainDatabaseType := common.MainDatabaseType()
	originalLogDatabaseType := common.LogDatabaseType()
	originalSQLDSN, hadSQLDSN := os.LookupEnv("SQL_DSN")

	common.IsMasterNode = false
	common.RedisEnabled = false
	common.SQLitePath = fmt.Sprintf("file:%s?mode=memory&cache=shared", strings.ReplaceAll(t.Name(), "/", "_"))
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	require.NoError(t, os.Setenv("SQL_DSN", "local"))
	require.NoError(t, model.InitDB())
	model.LOG_DB = model.DB
	require.NoError(t, model.DB.AutoMigrate(&model.User{}, &model.Token{}, &model.Ability{}))

	t.Cleanup(func() {
		if sqlDB, err := model.DB.DB(); err == nil {
			_ = sqlDB.Close()
		}
		common.IsMasterNode = originalIsMasterNode
		common.RedisEnabled = originalRedisEnabled
		common.SQLitePath = originalSQLitePath
		common.SetDatabaseTypes(originalMainDatabaseType, originalLogDatabaseType)
		if hadSQLDSN {
			require.NoError(t, os.Setenv("SQL_DSN", originalSQLDSN))
		} else {
			require.NoError(t, os.Unsetenv("SQL_DSN"))
		}
	})
}

package model

import (
	"cmp"
	"context"
	"database/sql"
	"math"
	"slices"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type cacheTokens struct {
	read, input int64
}

// OpenAI prompt tokens already include cache reads and writes. Anthropic
// reports them separately. A normalized upstream total takes precedence.
func inputCacheUsage(prompt int64, other string) cacheTokens {
	var fields struct {
		Total    int64  `json:"input_tokens_total"`
		Read     int64  `json:"cache_tokens"`
		Write    int64  `json:"cache_write_tokens"`
		Created  int64  `json:"cache_creation_tokens"`
		Write5m  int64  `json:"cache_creation_tokens_5m"`
		Write1h  int64  `json:"cache_creation_tokens_1h"`
		Semantic string `json:"usage_semantic"`
		Claude   bool   `json:"claude"`
	}
	if other != "" && common.UnmarshalJsonStr(other, &fields) != nil {
		return cacheTokens{}
	}
	if fields.Read < 0 || fields.Total < 0 {
		return cacheTokens{}
	}
	// Older Claude conversions only recorded the cache duration breakdown.
	separateCache := fields.Semantic == "anthropic" ||
		(fields.Semantic == "" && (fields.Claude || fields.Write5m > 0 || fields.Write1h > 0))
	input := prompt
	if fields.Total > 0 {
		input = fields.Total
	} else if separateCache {
		if prompt < 0 || fields.Write < 0 || fields.Created < 0 || fields.Write5m < 0 ||
			fields.Write1h < 0 || fields.Write5m > math.MaxInt64-fields.Write1h {
			return cacheTokens{}
		}
		write := fields.Write
		if write == 0 {
			write = max(fields.Created, fields.Write5m+fields.Write1h)
		}
		if math.MaxInt64-write-fields.Read < prompt {
			return cacheTokens{}
		}
		input += fields.Read + write
	}
	if input <= 0 || fields.Read > input {
		return cacheTokens{}
	}
	return cacheTokens{read: fields.Read, input: input}
}

func (c cacheTokens) plus(other cacheTokens) cacheTokens {
	return cacheTokens{read: c.read + other.read, input: c.input + other.input}
}

func (c cacheTokens) rate() *float64 {
	if c.input == 0 {
		return nil
	}
	percent := math.Round(float64(c.read)/float64(c.input)*10000) / 100
	return &percent
}

type CacheRateEntry struct {
	Name string  `json:"name"`
	Rate float64 `json:"rate"`
}

// Only names and percentages belong in the public response.
type PublicCacheRates struct {
	Overall *float64         `json:"overall"`
	Groups  []CacheRateEntry `json:"groups"`
	Models  []CacheRateEntry `json:"models"`
}

type cacheTotals struct {
	all    cacheTokens
	groups map[string]cacheTokens
	models map[string]cacheTokens
	users  map[int64]cacheTokens
}

func newCacheTotals() cacheTotals {
	return cacheTotals{
		groups: make(map[string]cacheTokens),
		models: make(map[string]cacheTokens),
		users:  make(map[int64]cacheTokens),
	}
}

func addCacheTotals[K comparable](dest, src map[K]cacheTokens) {
	for key, tokens := range src {
		dest[key] = dest[key].plus(tokens)
	}
}

func cacheRateEntries(totals map[string]cacheTokens) []CacheRateEntry {
	entries := make([]CacheRateEntry, 0, len(totals))
	for name, tokens := range totals {
		if rate := tokens.rate(); rate != nil {
			entries = append(entries, CacheRateEntry{Name: name, Rate: *rate})
		}
	}
	// Default each selector to the most used option, with stable tie breaking.
	slices.SortFunc(entries, func(a, b CacheRateEntry) int {
		if byInput := cmp.Compare(totals[b.Name].input, totals[a.Name].input); byInput != 0 {
			return byInput
		}
		return cmp.Compare(a.Name, b.Name)
	})
	return entries
}

type cacheRateSnapshot struct {
	sync.Mutex
	db          *gorm.DB
	refreshedAt time.Time
	recentStart int64
	history     cacheTotals
	recentUsers map[int64]cacheTokens
	public      PublicCacheRates
}

var logCacheRates cacheRateSnapshot

func (s *cacheRateSnapshot) invalidate() {
	s.Lock()
	defer s.Unlock()
	s.db = nil
}

// Keep a stable prefix and re-read the last few minutes for concurrent
// inserts. This works with a separate log database, including ClickHouse
// where log IDs are not sequential. Never cache request metadata.
func (s *cacheRateSnapshot) refresh(ctx context.Context, now time.Time) error {
	age := now.Sub(s.refreshedAt)
	if s.db == LOG_DB && age >= 0 && age < time.Minute {
		return nil
	}
	// Reconcile externally removed or backfilled logs once a day.
	rebuild := s.db != LOG_DB || age < 0 || s.refreshedAt.Unix()/86400 != now.Unix()/86400
	query := LOG_DB.WithContext(ctx).Model(&Log{}).
		Select("created_at", "user_id", "group", "model_name", "prompt_tokens", "other").
		Where("type = ?", LogTypeConsume)
	if !rebuild {
		query = query.Where("created_at >= ?", s.recentStart)
	}
	rows, err := query.Rows()
	if err != nil {
		return err
	}
	defer rows.Close()

	cutoff := now.Add(-2 * time.Minute).Unix()
	delta, recent := newCacheTotals(), newCacheTotals()
	for rows.Next() {
		var ts, userID, prompt sql.NullInt64
		var group, modelName, other sql.NullString
		if err := rows.Scan(&ts, &userID, &group, &modelName, &prompt, &other); err != nil {
			return reportDirectDatabaseError(query, err)
		}
		tokens := inputCacheUsage(prompt.Int64, other.String)
		if tokens.input == 0 {
			continue
		}
		totals := &delta
		if ts.Int64 >= cutoff {
			totals = &recent
		}
		totals.all = totals.all.plus(tokens)
		if group.String != "" {
			totals.groups[group.String] = totals.groups[group.String].plus(tokens)
		}
		if modelName.String != "" {
			totals.models[modelName.String] = totals.models[modelName.String].plus(tokens)
		}
		if userID.Int64 > 0 {
			totals.users[userID.Int64] = totals.users[userID.Int64].plus(tokens)
		}
	}
	if err := rows.Err(); err != nil {
		return reportDirectDatabaseError(query, err)
	}

	// Publish only after a complete scan. A failed refresh can be retried
	// without counting a partially processed range twice.
	if rebuild {
		s.history = delta
	} else {
		s.history.all = s.history.all.plus(delta.all)
		addCacheTotals(s.history.groups, delta.groups)
		addCacheTotals(s.history.models, delta.models)
		addCacheTotals(s.history.users, delta.users)
	}
	s.db, s.refreshedAt, s.recentStart = LOG_DB, now, cutoff
	s.recentUsers = recent.users
	addCacheTotals(recent.groups, s.history.groups)
	addCacheTotals(recent.models, s.history.models)
	s.public = PublicCacheRates{
		Overall: s.history.all.plus(recent.all).rate(),
		Groups:  cacheRateEntries(recent.groups),
		Models:  cacheRateEntries(recent.models),
	}
	return nil
}

func GetPublicCacheRates(ctx context.Context) (PublicCacheRates, error) {
	s := &logCacheRates
	s.Lock()
	defer s.Unlock()
	if err := s.refresh(ctx, time.Now()); err != nil {
		return PublicCacheRates{}, err
	}
	return s.public, nil
}

func GetUserCacheRate(ctx context.Context, userID int) (*float64, error) {
	if userID <= 0 {
		return nil, common.NewMessage("Invalid user ID")
	}
	s := &logCacheRates
	s.Lock()
	defer s.Unlock()
	if err := s.refresh(ctx, time.Now()); err != nil {
		return nil, err
	}
	id := int64(userID)
	return s.history.users[id].plus(s.recentUsers[id]).rate(), nil
}

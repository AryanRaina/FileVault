package rate

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

type Limiter struct {
	rdb   *redis.Client
	rps   int
	burst int
}

func NewLimiter(rdb *redis.Client, rps int, burst int) *Limiter {
	return &Limiter{rdb: rdb, rps: rps, burst: burst}
}

// Allow returns (allowed, remainingEstimate)
// very small/simple fixed-window implementation (works for small scale testing)
func (l *Limiter) Allow(ctx context.Context, userID int64) (bool, int64) {
	key := fmt.Sprintf("rate:%d", userID)
	val, err := l.rdb.Incr(ctx, key).Result()
	if err != nil {
		// Fail open: if Redis is unavailable, allow the request to avoid
		// blocking all traffic due to an infrastructure outage.
		return true, 0
	}
	if val == 1 {
		_ = l.rdb.Expire(ctx, key, time.Second)
	}
	limit := int64(l.rps + l.burst)
	if val <= limit {
		return true, limit - val
	}
	return false, 0
}

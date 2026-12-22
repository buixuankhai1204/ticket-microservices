package port

import "context"

type Locker interface {
	TryLock(ctx context.Context, key int64) (unlock func(), acquired bool, err error)
}

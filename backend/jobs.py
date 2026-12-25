"""Bounded retry state for the fixed, idempotent thumbnail catalog."""
LIMIT = 4


class Jobs:
    def __init__(self, redis, name):
        self.redis = redis
        self.name = name
        self.dead = name + ":dead"
        self.attempts = name + ":attempts"

    def enqueue(self, key):
        if not self.redis.sismember(self.dead, key):
            self.redis.sadd(self.name, key)

    def warm(self, ids):
        pending = set(ids) - self.redis.smembers(self.dead)
        if pending:
            self.redis.sadd(self.name, *pending)

    def process(self, ids, render, errors):
        key = self.redis.spop(self.name)
        if key is None:
            return False
        if key not in ids or self.redis.sismember(self.dead, key):
            return True
        try:
            render(key)
        except errors:
            if self.redis.hincrby(self.attempts, key, 1) >= LIMIT:
                with self.redis.pipeline(transaction=True) as tx:
                    tx.sadd(self.dead, key)
                    tx.srem(self.name, key)
                    tx.execute()
            else:
                self.enqueue(key)
            raise
        self.redis.hdel(self.attempts, key)
        return True

    def replay(self, ids):
        keys = set(ids) & self.redis.smembers(self.dead)
        if keys:
            with self.redis.pipeline(transaction=True) as tx:
                tx.srem(self.dead, *keys)
                tx.hdel(self.attempts, *keys)
                tx.sadd(self.name, *keys)
                tx.execute()
        return len(keys)

    def status(self):
        return dict(pending=self.redis.scard(self.name), failed=self.redis.scard(self.dead))

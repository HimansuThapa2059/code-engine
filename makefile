redis:
	docker run --name engine-redis \
		-p 6379:6379 \
		-d redis:alpine \
		redis-server --maxmemory 256mb --maxmemory-policy noeviction

logs-redis:
	docker logs -f engine-redis

remove-redis:
	docker stop engine-redis || true
	docker rm engine-redis || true

restart-redis: remove-redis redis

cli-redis:
	docker exec -it engine-redis redis-cli
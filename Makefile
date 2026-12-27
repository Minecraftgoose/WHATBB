.PHONY: build test clean

# 本地构建得到 dev 版（不参与更新检查）；发布版由 .github/workflows/release.yml 用 tag 注入版本号。
build:
	CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o WHAT_BB.exe .

test:
	go vet ./...
	go test ./...

clean:
	rm -f WHAT_BB.exe WHAT_BB-32.exe

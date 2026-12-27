.PHONY: build test clean

build:
	python3 tools/gen_resource.py --version dev --icon src/app.ico --srcdir src
	cd src && CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o ../WHAT_BB.exe .

test:
	cd src && go vet ./... && go test ./...

clean:
	rm -f WHAT_BB.exe WHAT_BB-32.exe

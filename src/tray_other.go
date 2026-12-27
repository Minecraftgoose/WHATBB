//go:build !windows

package main

import "time"

var quitHook func()

func runLoop(page string) {
	for {
		time.Sleep(time.Hour)
	}
}

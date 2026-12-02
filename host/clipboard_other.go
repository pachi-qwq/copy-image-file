//go:build !windows && !linux

package main

import "errors"

func copyImageFile(string) error { return errors.New("supported platforms are Windows and Linux") }

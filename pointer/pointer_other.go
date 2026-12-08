//go:build !darwin

package pointer

func Position() (int, int, bool) { return 0, 0, false }

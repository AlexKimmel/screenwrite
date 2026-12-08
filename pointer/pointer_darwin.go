//go:build darwin

package pointer

/*
#cgo LDFLAGS: -framework ApplicationServices
#include <ApplicationServices/ApplicationServices.h>
static int screenwrite_pointer(double *x, double *y) {
    CGEventRef event = CGEventCreate(NULL);
    if (!event) return 0;
    CGPoint point = CGEventGetLocation(event);
    CFRelease(event);
    *x = point.x;
    *y = point.y;
    return 1;
}
*/
import "C"

// Position reads the pointer without installing a global input event tap.
func Position() (int, int, bool) {
	var x, y C.double
	ok := C.screenwrite_pointer(&x, &y)
	return int(x), int(y), ok != 0
}

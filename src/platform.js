// The Android build substitutes an in-app workspace for the desktop HTTP service.
export const phone = null
export const request = (...args) => fetch(...args)

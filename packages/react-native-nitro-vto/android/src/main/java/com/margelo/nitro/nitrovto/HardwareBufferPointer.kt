package com.margelo.nitro.nitrovto

import android.hardware.HardwareBuffer

// HardwareBuffer <-> AHardwareBuffer* (cpp-adapter.cpp).
internal object HardwareBufferPointer {
  // Returns the AHardwareBuffer* with a +1 reference.
  @JvmStatic external fun acquire(buffer: HardwareBuffer): Long
  @JvmStatic external fun release(pointer: Long)
}

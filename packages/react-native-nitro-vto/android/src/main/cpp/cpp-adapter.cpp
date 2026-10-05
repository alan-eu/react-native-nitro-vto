#include <android/hardware_buffer.h>
#include <android/hardware_buffer_jni.h>
#include <jni.h>
#include <cstdint>
#include "NitroVtoOnLoad.hpp"

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
    return margelo::nitro::nitrovto::initialize(vm);
}

// HardwareBuffer -> AHardwareBuffer* (+1 reference), for ArFaceFrame.
extern "C" JNIEXPORT jlong JNICALL
Java_com_margelo_nitro_nitrovto_HardwareBufferPointer_acquire(JNIEnv* env, jclass, jobject buffer) {
    AHardwareBuffer* b = AHardwareBuffer_fromHardwareBuffer(env, buffer);
    AHardwareBuffer_acquire(b);
    return static_cast<jlong>(reinterpret_cast<uintptr_t>(b));
}

extern "C" JNIEXPORT void JNICALL
Java_com_margelo_nitro_nitrovto_HardwareBufferPointer_release(JNIEnv*, jclass, jlong pointer) {
    AHardwareBuffer_release(reinterpret_cast<AHardwareBuffer*>(static_cast<uintptr_t>(pointer)));
}

import ctypes as C, os, re
from pathlib import Path
P=C.c_void_p
I=C.c_int
U=C.c_uint
S=C.c_char_p
os.environ['EGL_PLATFORM']='surfaceless'
egl=C.CDLL('libEGL.so.1')
gles=C.CDLL('libGLESv2.so.2')
def bind(lib, name, typ, *args):
    result=getattr(lib,name); result.restype=typ;result.argtypes=args
    return result
display=bind(egl,'eglGetDisplay',P,P)(None)
assert bind(egl,'eglInitialize',U,P,C.POINTER(I),C.POINTER(I))(display,None,None)
assert bind(egl,'eglBindAPI',U,U)(0x30A0)
attrs=(I*9)(0x3033,1,0x3040,0x0040,0x3024,8,0x3023,8,0x3038)
configs=(P*1)(); num=I()
assert bind(egl,'eglChooseConfig',U,P,C.POINTER(I),C.POINTER(P),I,C.POINTER(I))(display,attrs,configs,1,C.byref(num)) and num.value
pbuf=(I*5)(0x3057,16,0x3056,16,0x3038)
surface=bind(egl,'eglCreatePbufferSurface',P,P,P,C.POINTER(I))(display,configs[0],pbuf)
ctxattr=(I*3)(0x3098,3,0x3038)
ctx=bind(egl,'eglCreateContext',P,P,P,P,C.POINTER(I))(display,configs[0],None,ctxattr)
assert surface and ctx
assert bind(egl,'eglMakeCurrent',U,P,P,P,P)(display,surface,surface,ctx)
shader=Path('atlas/shaders.js').read_text()
vertex,fragment=(re.search(fr'{typ}Shader:`(.*?)`',shader,re.S).group(1) for typ in ('vertex','fragment'))
vertex='#version 300 es\nprecision highp float; precision highp int;\n#define attribute in\n#define varying out\nin vec3 position;\nuniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;\n'+vertex
fragment='#version 300 es\nprecision highp float; precision highp int;\n#define varying in\n#define texture2D texture\nout highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\n'+fragment
shaders=[]
for ty,source in [(0x8B31,vertex),(0x8B30,fragment)]:
    id=bind(gles,'glCreateShader',U,U)(ty)
    encoded=S(source.encode())
    bind(gles,'glShaderSource',None,U,I,C.POINTER(S),C.POINTER(I))(id,1,C.byref(encoded),None)
    bind(gles,'glCompileShader',None,U)(id)
    status=I()
    bind(gles,'glGetShaderiv',None,U,U,C.POINTER(I))(id,0x8B81,C.byref(status))
    msg=C.create_string_buffer(32768)
    bind(gles,'glGetShaderInfoLog',None,U,I,C.POINTER(I),P)(id,len(msg),None,msg)
    assert status.value,msg.value.decode()
    shaders.append(id)
program=bind(gles,'glCreateProgram',U)()
for s in shaders:bind(gles,'glAttachShader',None,U,U)(program,s)
bind(gles,'glLinkProgram',None,U)(program)
status=I()
bind(gles,'glGetProgramiv',None,U,U,C.POINTER(I))(program,0x8B82,C.byref(status))
msg=C.create_string_buffer(32768)
bind(gles,'glGetProgramInfoLog',None,U,I,C.POINTER(I),P)(program,len(msg),None,msg)
assert status.value,msg.value.decode()
print("PASS City Signal + legacy vertex and fragment shader compile and link under EGL OpenGL ES 3")

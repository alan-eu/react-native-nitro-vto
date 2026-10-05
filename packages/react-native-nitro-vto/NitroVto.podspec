require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "NitroVto"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => "17.0" }
  s.source       = { :git => package["repository"]["url"], :tag => "#{s.version}" }

  s.source_files = [
    # Implementation (Swift)
    "ios/**/*.{swift}",
  ]

  load 'nitrogen/generated/ios/NitroVto+autolinking.rb'
  add_nitrogen_files(s)

  s.dependency 'React-jsi'
  s.dependency 'React-callinvoker'
  # No MediaPipe on iOS: its pods hang React Native at startup (their bundled
  # glog / abseil clash with React Native's), and the fallback isn't needed
  # there: iOS 17 (react-native-webgpu's minimum) means an A12+ iPhone, which
  # all support ARKit face tracking. The FaceLandmarker spec is a stub on iOS.
  s.dependency 'VisionCamera'
  install_modules_dependencies(s)
end

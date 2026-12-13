Pod::Spec.new do |s|
  s.name           = 'T3WatchLink'
  s.version        = '1.0.0'
  s.summary        = 'Turns a question spoken on the watch into text for the app.'
  s.description    = 'WatchConnectivity receiver with on-phone speech recognition.'
  s.author         = 'T3 Tools'
  s.homepage       = 'https://t3tools.com'
  s.platforms      = { :ios => '18.0' }
  s.source         = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift}'
end

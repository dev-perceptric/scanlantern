Pod::Spec.new do |s|
  s.name = 'ScanKit'
  s.version = '1.0.0'
  s.summary = 'Camera, text, clean-up and PDF tools for ScanLantern, built on Apple frameworks.'
  s.license = { type: 'Proprietary' }
  s.author = 'ScanLantern'
  s.homepage = 'https://scanlantern.com'
  s.platforms = { ios: '16.4' }
  s.swift_version = '5.9'
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'VisionKit', 'Vision', 'CoreImage', 'PDFKit', 'Contacts', 'ContactsUI', 'EventKit', 'EventKitUI', 'NetworkExtension', 'UserNotifications', 'CoreSpotlight'
  s.weak_frameworks = 'Translation', 'FoundationModels' # iOS 17.4 and iOS 26
  s.source_files = '**/*.swift'
end

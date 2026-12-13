#!/usr/bin/env ruby
# Adds an embedded watchOS app target to the Expo-generated iOS project.
# usage: ruby add-watch-target.rb <ios_dir> <watch_src_dir> <ios_bundle_id>
require 'xcodeproj'
require 'fileutils'

ios_dir, watch_src, ios_bundle = ARGV
abort 'usage: add-watch-target.rb <ios_dir> <watch_src_dir> <ios_bundle_id>' unless ios_bundle

proj_path = Dir.glob(File.join(ios_dir, '*.xcodeproj')).reject { |p| p.include?('Pods') }.first
abort 'no .xcodeproj found' unless proj_path
project = Xcodeproj::Project.open(proj_path)

app = project.targets.find { |t| t.product_type == 'com.apple.product-type.application' }
abort 'iOS app target not found' unless app
puts "iOS target: #{app.name}"

name = 'T3CodeWatch'
dest = File.join(ios_dir, name)
FileUtils.mkdir_p(dest)
FileUtils.cp(File.join(watch_src, 'T3WatchApp.swift'), dest)
FileUtils.cp_r(File.join(watch_src, 'Assets.xcassets'), dest)

watch = project.new_target(:application, name, :watchos, '10.0')
group = project.main_group.new_group(name, name)
ref = group.new_file('T3WatchApp.swift')
watch.add_file_references([ref])
watch.add_resources([group.new_file('Assets.xcassets')])

app_cfg = app.build_configurations.first.build_settings
watch.build_configurations.each do |cfg|
  s = cfg.build_settings
  s['PRODUCT_NAME'] = name
  s['PRODUCT_BUNDLE_IDENTIFIER'] = "#{ios_bundle}.watchkitapp"
  s['SDKROOT'] = 'watchos'
  s['TARGETED_DEVICE_FAMILY'] = '4'
  s['WATCHOS_DEPLOYMENT_TARGET'] = '10.0'
  s['SWIFT_VERSION'] = '5.0'
  s['GENERATE_INFOPLIST_FILE'] = 'YES'
  s['INFOPLIST_KEY_CFBundleDisplayName'] = 'T3 Code'
  s['INFOPLIST_KEY_WKApplication'] = 'YES'
  s['INFOPLIST_KEY_WKCompanionAppBundleIdentifier'] = ios_bundle
  s['MARKETING_VERSION'] = app_cfg['MARKETING_VERSION'] || '1.0'
  s['CURRENT_PROJECT_VERSION'] = app_cfg['CURRENT_PROJECT_VERSION'] || '1'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['SKIP_INSTALL'] = 'YES'
  s['ASSETCATALOG_COMPILER_APPICON_NAME'] = 'AppIcon'
  s['INFOPLIST_KEY_NSMicrophoneUsageDescription'] = 'Sesini kaydedip asistana sormak için.'
  s['ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS'] = 'NO'
end

embed = app.new_copy_files_build_phase('Embed Watch Content')
embed.dst_subfolder_spec = '16'
embed.dst_path = '$(CONTENTS_FOLDER_PATH)/Watch'
bf = embed.add_file_reference(watch.product_reference, true)
bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
app.add_dependency(watch)

project.save
puts "Added watch target #{name} (#{ios_bundle}.watchkitapp)"

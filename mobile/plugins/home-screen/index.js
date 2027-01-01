// Adds the Siri shortcuts to the app, and the widget next to it. Expo makes the Xcode project again for each build, so this runs each time.
const { IOSConfig, withDangerousMod, withPlugins, withXcodeProject } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const WIDGET = "ScanWidget";
const source = (name) => path.join(__dirname, name);

const withShortcuts = (config) => IOSConfig.XcodeProjectFile.withBuildSourceFile(config, { filePath: "Shortcuts.swift", contents: fs.readFileSync(source("Shortcuts.swift"), "utf8"), overwrite: true });

const info = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;

const withWidgetFiles = (config) =>
  withDangerousMod(config, ["ios", (mod) => {
    const folder = path.join(mod.modRequest.platformProjectRoot, WIDGET);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "Info.plist"), info);
    fs.copyFileSync(source(`${WIDGET}.swift`), path.join(folder, `${WIDGET}.swift`));
    return mod;
  }]);

const withWidgetTarget = (config) =>
  withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    if (project.pbxTargetByName(WIDGET)) return mod;
    const objects = project.hash.project.objects;
    // A project with one target has neither of these, and then the app wouldn't wait for the widget.
    objects.PBXTargetDependency ??= {};
    objects.PBXContainerItemProxy ??= {};

    const app = project.getFirstTarget().firstTarget;
    const appSettings = Object.values(objects.XCBuildConfiguration).find((item) => item.buildSettings?.PRODUCT_BUNDLE_IDENTIFIER)?.buildSettings ?? {};
    const target = project.addTarget(WIDGET, "app_extension", WIDGET, `${mod.ios.bundleIdentifier}.widget`);
    const group = project.addPbxGroup([`${WIDGET}.swift`, "Info.plist"], WIDGET, WIDGET);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    project.addBuildPhase([`${WIDGET}.swift`], "PBXSourcesBuildPhase", "Sources", target.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);

    const list = objects.XCConfigurationList[target.pbxNativeTarget.buildConfigurationList];
    for (const { value } of list.buildConfigurations) {
      Object.assign(objects.XCBuildConfiguration[value].buildSettings, {
        APPLICATION_EXTENSION_API_ONLY: "YES",
        CODE_SIGN_STYLE: "Automatic",
        CURRENT_PROJECT_VERSION: appSettings.CURRENT_PROJECT_VERSION ?? 1,
        GENERATE_INFOPLIST_FILE: "YES",
        INFOPLIST_FILE: `"${WIDGET}/Info.plist"`,
        INFOPLIST_KEY_CFBundleDisplayName: "ScanLantern",
        IPHONEOS_DEPLOYMENT_TARGET: appSettings.IPHONEOS_DEPLOYMENT_TARGET ?? "16.4",
        MARKETING_VERSION: mod.version ?? "1.0.0",
        SWIFT_VERSION: "5.0",
        TARGETED_DEVICE_FAMILY: '"1"',
      });
    }
    // Xcode's own name for the step that puts a widget inside the app. It goes before the scripts, which would otherwise wait for each other.
    const phases = objects.PBXNativeTarget[app ? project.getFirstTarget().uuid : ""].buildPhases;
    const copy = phases.findIndex(({ comment }) => comment === "Copy Files");
    const resources = phases.findIndex(({ comment }) => comment === "Resources");
    if (copy > resources) phases.splice(resources + 1, 0, ...phases.splice(copy, 1));
    return mod;
  });

module.exports = (config) => withPlugins(config, [withShortcuts, withWidgetFiles, withWidgetTarget]);

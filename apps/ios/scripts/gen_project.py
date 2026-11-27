#!/usr/bin/env python3
"""Writes Margin.xcodeproj/project.pbxproj. Source folders are synchronized groups, so new Swift files need no project
change; run this only to change targets or build settings:  python3 scripts/gen_project.py  (from apps/ios)."""
from pathlib import Path

NAMES = ("buildfile app syncgroup frameworks maingroup products target sources resources project projDebug projRelease "
         "tgtDebug tgtRelease projList tgtList pkgProduct pkgRef sharedgroup wappex wsyncgroup wtarget wsources wframeworks "
         "wresources wDebug wRelease wList embedphase embedfile dep proxy").split()
I = {k: "A1B2C3D4E5F6%012X" % i for i, k in enumerate(NAMES, 1)}

COMMON = """\
				ALWAYS_SEARCH_USER_PATHS = NO;
				CLANG_ENABLE_MODULES = YES;
				CLANG_ENABLE_OBJC_ARC = YES;
				CODE_SIGN_STYLE = Automatic;
				CURRENT_PROJECT_VERSION = 1;
				DEVELOPMENT_TEAM = LP69KBCK5T;
				ENABLE_STRICT_OBJC_MSGSEND = YES;
				ENABLE_USER_SCRIPT_SANDBOXING = YES;
				GCC_C_LANGUAGE_STANDARD = gnu17;
				IPHONEOS_DEPLOYMENT_TARGET = 26.0;
				LOCALIZATION_PREFERS_STRING_CATALOGS = YES;
				MARKETING_VERSION = 0.1.0;
				SDKROOT = iphoneos;
				SWIFT_APPROACHABLE_CONCURRENCY = YES;
				SWIFT_DEFAULT_ACTOR_ISOLATION = MainActor;
				SWIFT_UPCOMING_FEATURE_MEMBER_IMPORT_VISIBILITY = YES;
				SWIFT_VERSION = 5.0;
				TARGETED_DEVICE_FAMILY = "1,2";
"""
DEBUG = """\
				COPY_PHASE_STRIP = NO;
				DEBUG_INFORMATION_FORMAT = dwarf;
				ENABLE_TESTABILITY = YES;
				GCC_OPTIMIZATION_LEVEL = 0;
				ONLY_ACTIVE_ARCH = YES;
				SWIFT_ACTIVE_COMPILATION_CONDITIONS = "DEBUG $(inherited)";
				SWIFT_OPTIMIZATION_LEVEL = "-Onone";
"""
RELEASE = """\
				COPY_PHASE_STRIP = NO;
				DEBUG_INFORMATION_FORMAT = "dwarf-with-dsym";
				ENABLE_NS_ASSERTIONS = NO;
				SWIFT_COMPILATION_MODE = wholemodule;
				VALIDATE_PRODUCT = YES;
"""
APP = """\
				ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
				CODE_SIGN_ENTITLEMENTS = Config/Margin.entitlements;
				ENABLE_PREVIEWS = YES;
				GENERATE_INFOPLIST_FILE = YES;
				INFOPLIST_FILE = Config/Info.plist;
				INFOPLIST_KEY_CFBundleDisplayName = Margin;
				INFOPLIST_KEY_NSMicrophoneUsageDescription = "Margin records conversations you choose to capture, so it can transcribe them and write notes.";
				INFOPLIST_KEY_NSSpeechRecognitionUsageDescription = "Margin transcribes your recordings on this iPhone.";
				INFOPLIST_KEY_UIApplicationSceneManifest_Generation = YES;
				INFOPLIST_KEY_UIApplicationSupportsIndirectInputEvents = YES;
				INFOPLIST_KEY_UILaunchScreen_Generation = YES;
				INFOPLIST_KEY_UISupportedInterfaceOrientations = "UIInterfaceOrientationPortrait UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";
				LD_RUNPATH_SEARCH_PATHS = (
					"$(inherited)",
					"@executable_path/Frameworks",
				);
				PRODUCT_BUNDLE_IDENTIFIER = app.margin.Margin;
				PRODUCT_NAME = "$(TARGET_NAME)";
				SWIFT_EMIT_LOC_STRINGS = YES;
"""
WIDGETS = """\
				GENERATE_INFOPLIST_FILE = YES;
				INFOPLIST_FILE = "Config/Widgets-Info.plist";
				INFOPLIST_KEY_CFBundleDisplayName = Margin;
				LD_RUNPATH_SEARCH_PATHS = (
					"$(inherited)",
					"@executable_path/Frameworks",
					"@executable_path/../../Frameworks",
				);
				PRODUCT_BUNDLE_IDENTIFIER = app.margin.Margin.Widgets;
				PRODUCT_NAME = "$(TARGET_NAME)";
				SKIP_INSTALL = YES;
				SWIFT_EMIT_LOC_STRINGS = YES;
"""


def cfg(key, name, body):
    return f"\t\t{I[key]} /* {name} */ = {{\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {{\n{body}\t\t\t}};\n\t\t\tname = {name};\n\t\t}};\n"


def phase(key, isa, files=""):
    return (f"\t\t{I[key]} = {{\n\t\t\tisa = {isa};\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n{files}\t\t\t);\n"
            f"\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n")


def clist(key, d, r):
    return (f"\t\t{I[key]} = {{\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n\t\t\t\t{I[d]} /* Debug */,\n"
            f"\t\t\t\t{I[r]} /* Release */,\n\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t}};\n")


def target(key, name, cfglist, phases, deps, groups, product, ptype, packages=""):
    lines = lambda ids: "".join(f"\t\t\t\t{x},\n" for x in ids)
    return (f"\t\t{I[key]} /* {name} */ = {{\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = {I[cfglist]};\n"
            f"\t\t\tbuildPhases = (\n{lines(I[p] for p in phases)}\t\t\t);\n\t\t\tbuildRules = (\n\t\t\t);\n"
            f"\t\t\tdependencies = (\n{lines(I[d] for d in deps)}\t\t\t);\n"
            f"\t\t\tfileSystemSynchronizedGroups = (\n{lines(I[g] for g in groups)}\t\t\t);\n\t\t\tname = {name};\n{packages}"
            f"\t\t\tproductName = {name};\n\t\t\tproductReference = {I[product]};\n\t\t\tproductType = \"{ptype}\";\n\t\t}};\n")


def group(key, path):
    return f"\t\t{I[key]} /* {path} */ = {{isa = PBXFileSystemSynchronizedRootGroup; path = {path}; sourceTree = \"<group>\"; }};\n"


objects = "".join([
    "/* Begin PBXBuildFile section */\n",
    f"\t\t{I['buildfile']} /* MarginKit in Frameworks */ = {{isa = PBXBuildFile; productRef = {I['pkgProduct']}; }};\n",
    f"\t\t{I['embedfile']} /* MarginWidgets.appex in Embed Foundation Extensions */ = {{isa = PBXBuildFile; fileRef = {I['wappex']}; settings = {{ATTRIBUTES = (RemoveHeadersOnCopy, ); }}; }};\n",
    "/* End PBXBuildFile section */\n\n/* Begin PBXContainerItemProxy section */\n",
    f"\t\t{I['proxy']} = {{\n\t\t\tisa = PBXContainerItemProxy;\n\t\t\tcontainerPortal = {I['project']};\n\t\t\tproxyType = 1;\n"
    f"\t\t\tremoteGlobalIDString = {I['wtarget']};\n\t\t\tremoteInfo = MarginWidgets;\n\t\t}};\n",
    "/* End PBXContainerItemProxy section */\n\n/* Begin PBXCopyFilesBuildPhase section */\n",
    f"\t\t{I['embedphase']} /* Embed Foundation Extensions */ = {{\n\t\t\tisa = PBXCopyFilesBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n"
    f"\t\t\tdstPath = \"\";\n\t\t\tdstSubfolderSpec = 13;\n\t\t\tfiles = (\n\t\t\t\t{I['embedfile']},\n\t\t\t);\n"
    f"\t\t\tname = \"Embed Foundation Extensions\";\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n",
    "/* End PBXCopyFilesBuildPhase section */\n\n/* Begin PBXFileReference section */\n",
    f"\t\t{I['app']} /* Margin.app */ = {{isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = Margin.app; sourceTree = BUILT_PRODUCTS_DIR; }};\n",
    f"\t\t{I['wappex']} /* MarginWidgets.appex */ = {{isa = PBXFileReference; explicitFileType = \"wrapper.app-extension\"; includeInIndex = 0; path = MarginWidgets.appex; sourceTree = BUILT_PRODUCTS_DIR; }};\n",
    "/* End PBXFileReference section */\n\n/* Begin PBXFileSystemSynchronizedRootGroup section */\n",
    group("syncgroup", "Margin"), group("sharedgroup", "Shared"), group("wsyncgroup", "MarginWidgets"),
    "/* End PBXFileSystemSynchronizedRootGroup section */\n\n/* Begin PBXFrameworksBuildPhase section */\n",
    phase("frameworks", "PBXFrameworksBuildPhase", f"\t\t\t\t{I['buildfile']},\n"), phase("wframeworks", "PBXFrameworksBuildPhase"),
    "/* End PBXFrameworksBuildPhase section */\n\n/* Begin PBXGroup section */\n",
    f"\t\t{I['maingroup']} = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n\t\t\t\t{I['syncgroup']},\n\t\t\t\t{I['sharedgroup']},\n"
    f"\t\t\t\t{I['wsyncgroup']},\n\t\t\t\t{I['products']},\n\t\t\t);\n\t\t\tsourceTree = \"<group>\";\n\t\t}};\n",
    f"\t\t{I['products']} /* Products */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n\t\t\t\t{I['app']},\n\t\t\t\t{I['wappex']},\n"
    f"\t\t\t);\n\t\t\tname = Products;\n\t\t\tsourceTree = \"<group>\";\n\t\t}};\n",
    "/* End PBXGroup section */\n\n/* Begin PBXNativeTarget section */\n",
    target("target", "Margin", "tgtList", ["sources", "frameworks", "resources", "embedphase"], ["dep"], ["syncgroup", "sharedgroup"],
           "app", "com.apple.product-type.application", f"\t\t\tpackageProductDependencies = (\n\t\t\t\t{I['pkgProduct']},\n\t\t\t);\n"),
    target("wtarget", "MarginWidgets", "wList", ["wsources", "wframeworks", "wresources"], [], ["wsyncgroup", "sharedgroup"],
           "wappex", "com.apple.product-type.app-extension"),
    "/* End PBXNativeTarget section */\n\n/* Begin PBXProject section */\n",
    f"\t\t{I['project']} /* Project object */ = {{\n\t\t\tisa = PBXProject;\n\t\t\tattributes = {{\n\t\t\t\tBuildIndependentTargetsInParallel = 1;\n"
    f"\t\t\t\tLastSwiftUpdateCheck = 2720;\n\t\t\t\tLastUpgradeCheck = 2720;\n\t\t\t\tTargetAttributes = {{\n"
    f"\t\t\t\t\t{I['target']} = {{ CreatedOnToolsVersion = 27.2; }};\n\t\t\t\t\t{I['wtarget']} = {{ CreatedOnToolsVersion = 27.2; }};\n"
    f"\t\t\t\t}};\n\t\t\t}};\n\t\t\tbuildConfigurationList = {I['projList']};\n\t\t\tdevelopmentRegion = en;\n\t\t\thasScannedForEncodings = 0;\n"
    f"\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\n\t\t\tmainGroup = {I['maingroup']};\n\t\t\tminimizedProjectReferenceProxies = 1;\n"
    f"\t\t\tpackageReferences = (\n\t\t\t\t{I['pkgRef']},\n\t\t\t);\n\t\t\tpreferredProjectObjectVersion = 77;\n"
    f"\t\t\tproductRefGroup = {I['products']};\n\t\t\tprojectDirPath = \"\";\n\t\t\tprojectRoot = \"\";\n"
    f"\t\t\ttargets = (\n\t\t\t\t{I['target']},\n\t\t\t\t{I['wtarget']},\n\t\t\t);\n\t\t}};\n",
    "/* End PBXProject section */\n\n/* Begin PBXResourcesBuildPhase section */\n",
    phase("resources", "PBXResourcesBuildPhase"), phase("wresources", "PBXResourcesBuildPhase"),
    "/* End PBXResourcesBuildPhase section */\n\n/* Begin PBXSourcesBuildPhase section */\n",
    phase("sources", "PBXSourcesBuildPhase"), phase("wsources", "PBXSourcesBuildPhase"),
    "/* End PBXSourcesBuildPhase section */\n\n/* Begin PBXTargetDependency section */\n",
    f"\t\t{I['dep']} = {{\n\t\t\tisa = PBXTargetDependency;\n\t\t\ttarget = {I['wtarget']};\n\t\t\ttargetProxy = {I['proxy']};\n\t\t}};\n",
    "/* End PBXTargetDependency section */\n\n/* Begin XCBuildConfiguration section */\n",
    cfg("projDebug", "Debug", COMMON + DEBUG), cfg("projRelease", "Release", COMMON + RELEASE),
    cfg("tgtDebug", "Debug", APP), cfg("tgtRelease", "Release", APP),
    cfg("wDebug", "Debug", WIDGETS), cfg("wRelease", "Release", WIDGETS),
    "/* End XCBuildConfiguration section */\n\n/* Begin XCConfigurationList section */\n",
    clist("projList", "projDebug", "projRelease"), clist("tgtList", "tgtDebug", "tgtRelease"), clist("wList", "wDebug", "wRelease"),
    "/* End XCConfigurationList section */\n\n/* Begin XCLocalSwiftPackageReference section */\n",
    f"\t\t{I['pkgRef']} /* MarginKit */ = {{\n\t\t\tisa = XCLocalSwiftPackageReference;\n\t\t\trelativePath = MarginKit;\n\t\t}};\n",
    "/* End XCLocalSwiftPackageReference section */\n\n/* Begin XCSwiftPackageProductDependency section */\n",
    f"\t\t{I['pkgProduct']} /* MarginKit */ = {{\n\t\t\tisa = XCSwiftPackageProductDependency;\n\t\t\tproductName = MarginKit;\n\t\t}};\n",
    "/* End XCSwiftPackageProductDependency section */\n",
])

pbx = ("// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 77;\n\tobjects = {\n\n"
       + objects + f"\t}};\n\trootObject = {I['project']} /* Project object */;\n}}\n")
out = Path(__file__).resolve().parent.parent / "Margin.xcodeproj" / "project.pbxproj"
out.write_text(pbx)
print("wrote", out)

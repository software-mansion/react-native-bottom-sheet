module.exports = {
  dependency: {
    platforms: {
      android: {
        libraryName: 'ReactNativeBottomSheetSpec',
        componentDescriptors: [
          'BottomSheetViewComponentDescriptor',
          'BottomSheetSurfaceViewComponentDescriptor',
          'BottomSheetBottomAnchoredContentViewComponentDescriptor',
          'BottomSheetContentWrapperViewComponentDescriptor',
          'BottomSheetPortalHostViewComponentDescriptor',
        ],
        cmakeListsPath: 'src/main/jni/CMakeLists.txt',
      },
    },
  },
};

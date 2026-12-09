import { codegenNativeComponent, type ViewProps } from 'react-native';

// The native host identifies the anchored slot by type and owns its geometry.
export interface NativeProps extends ViewProps {}

export default codegenNativeComponent<NativeProps>(
  'BottomSheetBottomAnchoredContentView'
);

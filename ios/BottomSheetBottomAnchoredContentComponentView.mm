#import "BottomSheetBottomAnchoredContentComponentView.h"

#import "../common/cpp/react/renderer/components/ReactNativeBottomSheetSpec/ComponentDescriptors.h"

#import <React/RCTFabricComponentsPlugins.h>

using namespace facebook::react;

@implementation BottomSheetBottomAnchoredContentComponentView

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    const auto &defaultProps = BottomSheetBottomAnchoredContentViewShadowNode::defaultSharedProps();
    _props = defaultProps;
  }
  return self;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<BottomSheetBottomAnchoredContentViewComponentDescriptor>();
}

@end

Class<RCTComponentViewProtocol> BottomSheetBottomAnchoredContentViewCls(void)
{
  return BottomSheetBottomAnchoredContentComponentView.class;
}

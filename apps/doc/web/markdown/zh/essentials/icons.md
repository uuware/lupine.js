---
title: 图标
---

# 图标

lupine.web 的 `Icon` 显示 `lupine.core/icons` 的图标（24 × 24，线条），和原生应用是同一套图标。页面里只包含导入了的图标：

```tsx
import { Icon } from 'lupine.web';
import * as icons from 'lupine.core/icons';

<Icon name={icons.close} onClick={close} />   // 1em，文字的颜色
<Icon name={icons.star} size={20} fill />
const mine = { mine: 'M4 4L20 20' };          // 自己的图标：路径数据
<Icon name={mine} class='big' />
```

图标字体也可以用，按类名显示：`<i class='ifc-icon ma-close'></i>`。用 [Icons Font Customization](https://github.com/uuware/icons-font-customization) 生成：从 78,000 多个免费图标里挑选需要的，生成字体（woff2、woff、ttf）和 CSS，只包含选中的图标。

SVG 文件导入后是文本；`sanitizeSvgContent` 会去掉脚本和事件属性：

```tsx
import { sanitizeSvgContent } from 'lupine.web';
import logo from './logo.svg';

const Logo = () => <span class='logo' dangerouslySetInnerHTML={sanitizeSvgContent(logo)}></span>;
```

原生应用里用 [图标](../native/canvas)。

# 美术素材

背景 `assets/jungle.webp` 和标题 `assets/title.webp` 由内置 ImageGen 生成，再编码为 WebP。提示词如下。

## 雨林背景

Use case: illustration-story. Asset type: wide 16:9 background illustration for a premium casual jungle board game. Create a beautiful richly layered, immersive, lush tropical rainforest clearing at early morning light. The entire image is a painterly, stylized 2.5D animation environment, crisp clean silhouettes and appealing large rounded shapes, carefully art directed like feature animation background art. A luminous turquoise lagoon and small distant misty waterfalls over mossy rocks visible through the trees on both the left and right at middle-distance. Thick old curving jungle tree trunks at the extreme sides, canopy overhead, a few hanging twisting vines, large banana, fern and split monstera leaves layered framing the edges. Little touches of orange tropical flowers in bottom corners, a few floating golden firefly motes. Keep a lot of cool dark deep petrol teal, emerald and pine green in the left and right thirds, with selective touches of bright lime sunlight on leaves. A soft golden-green misty pool of diffused morning light filters into the clearing through the canopy at upper middle, gentle diagonal rays. Foreground bottom is quite dark and leafy. Center of the illustration will be completely covered by a tall game board added later so put the beautiful scenery and framing details at the sides. Full bleed, depth and atmosphere. Calm, inviting, magical, restrained details, clear value grouping. No characters, no animals, no people, no text, no signs, no UI, no logos, no board, no man-made objects, no border. Landscape 1792x1024.

## 标题

Use case: logo-brand. Transparent cutout asset for a polished casual jungle strategy game. An original, beautiful, playful and bold Chinese game logotype sticker. A very wide horizontal arrangement across a transparent canvas. Text (verbatim): "斗兽棋". Exactly these three simplified Chinese characters, upright on a single horizontal line, very legible, slightly bouncy, chunky hand-shaped cartoon block lettering. Characters have bright creamy yellow fronts that subtly shade to golden orange at the bottom, ivory beveled highlights along the upper edges, thick extruded deep brown to dark chocolate outlines with a slight wood grain effect on the sides, as if carved in 3D and cel shaded by a wonderful animation artist. Frame these three characters with just a few well-drawn vivid jungle leaves peeking out behind the lettering at the left and right ends, and ONE small cute orange pawprint above the upper right part of the last letter. The lettering itself is the main shape. Just the three Chinese characters with tasteful leaf accents. Compact 2.5:1 horizontal silhouette, all elements fully in frame, standalone on a completely transparent background. No banner, no base, no plaque, no signboard, no English, no additional text or objects, no animals.

## 3D 棋子

在项目目录运行以下命令可以重新生成全部棋子。模型、灯光和正交摄影机都由脚本创建，预渲染在本机完成。

```sh
blender -b -t 6 -P tools/render_pieces.py
for i in 1 2 3 4 5 6 7 8; do
  cwebp -q 94 -m 6 "/tmp/dsq-pieces/$i.png" -o "assets/$i.webp"
done
```

## 头像

以下两张头像也使用内置 ImageGen。

### 电脑（assets/robot.webp）

Use case: stylized-concept. A single beautiful premium 3D rendered game avatar for a playful, polished casual jungle strategy game. Cute bold iconic chibi toy proportions, large expressive face, a slight 3/4 turn toward the right but looking toward viewer. Close up of just the head and very top of the shoulders. Entire head must be in frame with no hair, ears or hat cropped off. Big simple readable shapes, high saturation rich warm colors, soft painterly shaded 3D animation with smooth surfaces, slightly exaggerated features, bright upper left key light and golden rim light, crisp silhouette that is readable at 64x64 px. Standalone transparent cut-out asset, square composition with face occupying most of frame. No background, no border, no lettering, no stand, no badge. The subject is an endearing white and vermilion red robot mascot with a smooth rounded rectangular glossy white helmet shell, a shiny dark navy single visor with two bright golden yellow vertical oval light eyes and no mouth. Candy red panels and accents on shell and circular red ear pods on sides, one tiny red tipped antenna on top. A small red bandana around the base. Friendly yet formidable.

### 玩家（assets/explorer.webp）

Use case: stylized-concept. A single beautiful premium 3D rendered game avatar for a playful, polished casual jungle strategy game. Cute bold iconic chibi toy proportions, large expressive face, a slight 3/4 turn toward the right but looking toward viewer. Close up of just the head and very top of the shoulders. Entire head must be in frame with no hair, ears or hat cropped off. Big simple readable shapes, high saturation rich warm colors, soft painterly shaded 3D animation with smooth surfaces, slightly exaggerated features, bright upper left key light and golden rim light, crisp silhouette that is readable at 64x64 px. Standalone transparent cut-out asset, square composition with face occupying most of frame. No background, no border, no lettering, no stand, no badge. The subject is a confident and cheerful young explorer boy with tan skin, tousled chestnut brown hair, big brown friendly eyes, a smile, shiny blue bandana scarf, wearing a khaki tan safari explorer's pith helmet with warm brown leather hat-band, tiny gold emblem with a paw, and one small green leaf tucked into it on the side. The young hero of a jungle adventure.

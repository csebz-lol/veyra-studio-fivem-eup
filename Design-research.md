# Veyra Studio design notes

The most useful Photoshop workflow for EUP is trying several uniform designs without having to redraw the badge, reimport the source, or guess how a flat texture fits a shirt.

## What shipped

- [Photoshop layer masks](https://helpx.adobe.com/photoshop/desktop/create-masks/layer-masks/edit-and-refine-layer-masks.html) let artists hide and reveal parts of a layer. In Veyra, use a mask to trim the edge of a badge at a pocket. The mask travels with the badge.
- [Nondestructive editing](https://helpx.adobe.com/photoshop/desktop/create-manage-layers/create-layer-compositions/non-destructive-editing-techniques.html) informed the color controls. Keep the artwork editable and tune its brightness, contrast, saturation and hue. Use fabric recoloring on dark base textures.
- [Smart Guides](https://helpx.adobe.com/photoshop/desktop/use-grids-measurement-guides/alignment-grids-guides/work-efficiently-with-smart-guides.html) inspired edge and center snapping. Align lettering under a logo, then check it on the model. The center of a texture can be far from the center of the chest.
- [Photoshop snapshots](https://helpx.adobe.com/photoshop/desktop/get-started/set-up-toolbars-panels/create-work-snapshots.html) inspired named versions. Veyra keeps them locally per garment variant. Preview a version from the current camera angle before restoring.
- [Substance 3D Painter symmetry](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/painting/symmetry/symmetry) inspired mirrored painting. For matching sleeves, paint on the model. The flat canvas mirrors around the image center, so it works best for symmetric texture layouts.

## Next priorities

1. Linked layer groups would let you resize a badge, rank and name together. Test that undo restores the entire group and that text remains editable.
2. A projected decal tool could place artwork across UV seams. Test it on a shoulder seam and verify that the design does not bleed onto the back.
3. An export check could flag shared texture areas and show which FiveM clothing slot will change before writing the file.

## Export research, December 2026

- [grzyClothTool](https://forum.cfx.re/t/grzyclothtool-create-and-manage-gta5-addon-clothing-packs/5219884) builds addon packs. Addon items have their own files, so Veyra now exports a new clothing item by default.
- The [addon clothing guide](https://forum.cfx.re/t/how-to-stream-clothes-and-props-as-addons-for-mp-freemode-models/3345474) describes the ymt, meta and manifest files. Veyra copies the item's own settings from the game's record.
- Some shaders use diffuse alpha as a palette index. Veyra makes those textures solid, otherwise the game recolors them per slot.
- Still open: addon props, items with moving cloth, and several designs in one pack.

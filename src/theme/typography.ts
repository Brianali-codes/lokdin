// src/theme/typography.ts
import React from 'react';
import { Platform, StyleSheet, Text, TextInput, type StyleProp, type TextStyle } from 'react-native';

export const MONTSERRAT_FONTS = {
  regular: 'Montserrat_400Regular',
  medium: 'Montserrat_500Medium',
  semibold: 'Montserrat_600SemiBold',
  bold: 'Montserrat_700Bold',
  extrabold: 'Montserrat_800ExtraBold',
  black: 'Montserrat_900Black',
} as const;

export function resolveMontserratFamily(weight?: TextStyle['fontWeight']): string {
  switch (String(weight ?? '400')) {
    case '900':
      return MONTSERRAT_FONTS.black;
    case '800':
      return MONTSERRAT_FONTS.extrabold;
    case '700':
    case 'bold':
      return MONTSERRAT_FONTS.bold;
    case '600':
      return MONTSERRAT_FONTS.semibold;
    case '500':
      return MONTSERRAT_FONTS.medium;
    default:
      return MONTSERRAT_FONTS.regular;
  }
}

let installed = false;

/**
 * Applies Montserrat globally to <Text> and <TextInput> based on their existing fontWeight,
 * preserving explicit `monospace` styles (e.g. Chalk Sketch theme and DSP frequency readouts).
 */
export function installGlobalMontserrat() {
  if (installed) return;
  installed = true;

  const patchComponent = (Comp: unknown) => {
    const target = Comp as { render?: (props: { style?: StyleProp<TextStyle> }, ref: unknown) => React.ReactElement };
    if (typeof target?.render !== 'function') return;

    const originalRender = target.render;
    target.render = function patchedRender(
      props: { style?: StyleProp<TextStyle> },
      ref: unknown
    ) {
      const flat = StyleSheet.flatten(props?.style) as TextStyle | undefined;
      if (flat?.fontFamily === 'monospace') {
        return originalRender.call(this, props, ref);
      }

      const mappedFamily =
        flat?.fontFamily && flat.fontFamily.startsWith('Montserrat_')
          ? flat.fontFamily
          : resolveMontserratFamily(flat?.fontWeight);

      const overrideStyle: TextStyle =
        Platform.OS === 'android'
          ? { fontFamily: mappedFamily, fontWeight: undefined }
          : { fontFamily: mappedFamily };

      return originalRender.call(
        this,
        { ...props, style: [props?.style, overrideStyle] },
        ref
      );
    };
  };

  try {
    patchComponent(Text);
    patchComponent(TextInput);
  } catch {
    // Fallback safely if the runtime freezes Text.render
  }
}
import {mergeProps} from '@base-ui/react/merge-props';
import * as stylex from '@stylexjs/stylex';
import {colors} from '../styles/colors.stylex';
import {spacing} from '../styles/spacing.stylex';
import {radii} from '../styles/radii.stylex';
import type {ComponentPropsWithRef, ReactElement} from 'react';

export function Section(props: ComponentPropsWithRef<'section'>): ReactElement {
  return <section {...mergeProps<'section'>(stylex.props(styles.root), props)} />;
}

const styles = stylex.create({
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
    minWidth: 0,
    padding: {default: 19, '@media (max-width: 700px)': spacing.lg},
    backgroundColor: colors.surface,
    borderRadius: radii.panel,
    borderWidth: 1,
    borderColor: colors.border,
  },
});

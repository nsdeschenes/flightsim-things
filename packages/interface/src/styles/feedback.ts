import * as stylex from '@stylexjs/stylex';
import {colors} from './colors.stylex';
import {spacing} from './spacing.stylex';
import {typography} from './typography.stylex';
import {radii} from './radii.stylex';

export const feedbackStyles = stylex.create({
  link: {
    color: colors.primary,
    fontWeight: typography.medium,
    display: 'block',
    marginTop: spacing.md,
  },
  hiddenLabel: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
  label: {fontSize: typography.label, fontWeight: typography.medium},
  error: {color: colors.errorText, fontSize: typography.small, marginTop: spacing.xs},
  success: {
    color: colors.successText,
    backgroundColor: colors.successBackground,
    borderRadius: radii.sm,
    padding: spacing.sm,
  },
  alert: {
    color: colors.errorText,
    backgroundColor: colors.errorBackground,
    borderRadius: radii.sm,
    padding: spacing.sm,
  },
});

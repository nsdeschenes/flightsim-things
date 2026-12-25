import {mergeProps} from '@base-ui/react/merge-props';
import * as stylex from '@stylexjs/stylex';
import {colors} from '../styles/colors.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';
import type {ComponentPropsWithRef, ReactElement} from 'react';

export function TableContainer(props: ComponentPropsWithRef<'div'>): ReactElement {
  return <div {...mergeProps<'div'>(stylex.props(styles.container), props)} />;
}

export type TableProps = ComponentPropsWithRef<'table'> & {responsive?: boolean};

export function Table({responsive, ...props}: TableProps): ReactElement {
  return (
    <table
      {...mergeProps<'table'>(
        stylex.props(styles.table, responsive && styles.responsive),
        props
      )}
    />
  );
}

export function TableRow(props: ComponentPropsWithRef<'tr'>): ReactElement {
  return <tr {...mergeProps<'tr'>(stylex.props(styles.row), props)} />;
}

export function TableCaption(props: ComponentPropsWithRef<'caption'>): ReactElement {
  return <caption {...mergeProps<'caption'>(stylex.props(styles.caption), props)} />;
}

export function TableHeaderCell(props: ComponentPropsWithRef<'th'>): ReactElement {
  return <th {...mergeProps<'th'>(stylex.props(styles.cell, styles.header), props)} />;
}

export function TableCell(props: ComponentPropsWithRef<'td'>): ReactElement {
  return <td {...mergeProps<'td'>(stylex.props(styles.cell), props)} />;
}

const styles = stylex.create({
  row: {
    backgroundColor: {
      default: colors.transparent,
      ':hover': colors.workspace,
      ':is([aria-selected="true"])': colors.selected,
    },
    color: colors.text,
  },
  container: {overflowX: 'auto', marginTop: spacing.lg},
  table: {width: '100%', minWidth: 640, borderCollapse: 'collapse', textAlign: 'left'},
  responsive: {minWidth: 0},
  caption: {textAlign: 'left', fontWeight: 600, marginBottom: spacing.sm},
  header: {
    fontFamily: typography.family,
    backgroundColor: colors.pageBackground,
    color: colors.textMuted,
    fontSize: typography.small,
    fontWeight: typography.medium,
  },
  cell: {
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    overflowWrap: 'anywhere',
  },
});

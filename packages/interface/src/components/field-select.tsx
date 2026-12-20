import {Check, ChevronDown} from 'lucide-react';
import {Select} from '@base-ui/react/select';
import * as stylex from '@stylexjs/stylex';
import {controlStyles} from '../styles/control-styles';
import {colors} from '../styles/colors.stylex';
import {spacing} from '../styles/spacing.stylex';
import {radii} from '../styles/radii.stylex';

export function FieldSelect<Value extends string>({
  items,
  icon,
  label,
  disabled,
  name,
  value,
  onValueChange,
  onBlur,
}: {
  icon?: React.ReactNode;
  items: Record<string, string>;
  label?: string;
  disabled?: boolean;
  name: string;
  value: Value;
  onValueChange: (value: Value) => void;
  onBlur?: () => void;
}) {
  return (
    <Select.Root<Value>
      items={items}
      name={name}
      disabled={disabled}
      value={value}
      onValueChange={next => {
        if (next !== null) {
          onValueChange(next);
        }
      }}
    >
      <Select.Trigger
        aria-label={label}
        onBlur={onBlur}
        {...stylex.props(controlStyles.root, selectStyles.selectTrigger)}
      >
        {icon}
        <Select.Value />
        <Select.Icon {...stylex.props(selectStyles.icon)}>
          <ChevronDown size={15} aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={4}>
          <Select.Popup {...stylex.props(selectStyles.selectPopup)}>
            <Select.List>
              {Object.entries(items).map(([itemValue, label]) => (
                <Select.Item
                  key={itemValue}
                  value={itemValue}
                  {...stylex.props(selectStyles.selectItem)}
                >
                  <Select.ItemText>{label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check size={16} aria-hidden />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

const selectStyles = stylex.create({
  icon: {display: 'flex', marginLeft: 'auto'},
  selectTrigger: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minWidth: 0,
    width: '100%',
  },
  selectPopup: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.controlBorder,
    borderRadius: radii.control,
    padding: spacing.xs,
    minWidth: 'var(--anchor-width)',
    maxHeight: 'var(--available-height)',
    overflowY: 'auto',
    zIndex: 10,
  },
  selectItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.lg,
    padding: spacing.sm,
    borderRadius: radii.sm,
    cursor: 'pointer',
    backgroundColor: {
      default: colors.transparent,
      ':is([data-selected])': colors.selected,
      ':is([data-highlighted])': colors.primary,
    },
    color: {
      default: colors.text,
      ':is([data-selected])': colors.onSelected,
      ':is([data-highlighted])': colors.onPrimary,
    },
    outlineStyle: 'none',
  },
});

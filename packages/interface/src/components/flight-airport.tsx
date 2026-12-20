import {Autocomplete} from '@base-ui/react/autocomplete';
import * as stylex from '@stylexjs/stylex';
import {Link} from '@tanstack/react-router';
import {useState} from 'react';
import type {FlightAirports} from '../library';
import {colors} from '../styles/colors.stylex';
import {controlStyles} from '../styles/control-styles';
import {radii} from '../styles/radii.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';
import {FieldControl} from './field-control';

export type FlightInputProps = {
  airports: FlightAirports;
  id: string;
  disabled: boolean;
  value: string;
  onValueChange: (value: string) => void;
  onBlur: () => void;
  placeholder: string;
};

export function FlightInput({airports, ...input}: FlightInputProps) {
  return input.id === 'departure' || input.id === 'arrival' ? (
    <AirportInput airports={airports} {...input} />
  ) : (
    <FieldControl {...input} />
  );
}

function AirportInput({airports, ...input}: FlightInputProps) {
  const [open, setOpen] = useState(false);
  const {byCode} = airports;
  const query = input.value.trim().toUpperCase();
  const match = byCode.get(query);
  const suggestions = open ? airports.suggestions(query) : [];
  return (
    <Autocomplete.Root
      items={suggestions}
      filter={null}
      open={open && suggestions.length > 0}
      onOpenChange={setOpen}
      openOnInputClick
      disabled={input.disabled}
      value={input.value}
      onValueChange={input.onValueChange}
    >
      <Autocomplete.Input
        id={input.id}
        placeholder={input.placeholder}
        onBlur={() => {
          setOpen(false);
          input.onBlur();
        }}
        {...stylex.props(controlStyles.root, styles.input)}
      />
      {match && <span {...stylex.props(styles.match)}>{match}</span>}
      <Autocomplete.Portal>
        <Autocomplete.Positioner
          align="start"
          sideOffset={4}
          {...stylex.props(styles.positioner)}
        >
          <Autocomplete.Popup {...stylex.props(styles.popup)}>
            <Autocomplete.List>
              {(code: string) => (
                <Autocomplete.Item
                  key={code}
                  value={code}
                  {...stylex.props(styles.option)}
                >
                  <strong>{code}</strong> {byCode.get(code)}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}

export function FlightAirport({
  code,
  airports,
}: {
  code: string;
  airports: FlightAirports;
}) {
  const match = airports.byCode.get(code);
  return match ? (
    <Link
      to="/scenery"
      search={{airport: code}}
      title={match}
      {...stylex.props(styles.link)}
    >
      {code}
    </Link>
  ) : (
    code
  );
}

const styles = stylex.create({
  input: {
    width: '100%',
    minWidth: 0,
    cursor: 'text',
    '::placeholder': {color: colors.textMuted, opacity: 1},
  },
  match: {
    fontSize: typography.small,
    color: colors.textMuted,
    overflowWrap: 'anywhere',
    marginTop: spacing.xs,
  },
  positioner: {zIndex: 10},
  popup: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.controlBorder,
    borderRadius: radii.control,
    width: 'min(360px, var(--available-width))',
    maxHeight: 'min(260px, var(--available-height))',
    overflowY: 'auto',
    padding: spacing.xs,
  },
  option: {
    cursor: 'pointer',
    padding: spacing.sm,
    borderRadius: radii.sm,
    overflowWrap: 'anywhere',
    backgroundColor: {
      default: colors.transparent,
      ':is([data-highlighted])': colors.primary,
    },
    color: {default: colors.text, ':is([data-highlighted])': colors.onPrimary},
  },
  link: {color: colors.primary, textDecorationLine: 'underline', textUnderlineOffset: 3},
});

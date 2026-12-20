import {Field} from '@base-ui/react/field';
import * as stylex from '@stylexjs/stylex';
import type {ReactNode} from 'react';
import {feedbackStyles} from '../styles/feedback';

export function FormField({
  field,
  label,
  hideLabel,
  inputId,
  className,
  disabled,
  children,
}: {
  field: {
    name: string;
    state: {
      meta: {isValid: boolean; isDirty: boolean; isTouched: boolean; errors: unknown[]};
    };
  };
  label: string;
  hideLabel?: boolean;
  inputId?: string;
  className?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const {isValid, isDirty, isTouched, errors} = field.state.meta;
  return (
    <Field.Root
      name={field.name}
      invalid={!isValid}
      dirty={isDirty}
      touched={isTouched}
      disabled={disabled}
      className={className}
    >
      <Field.Label
        {...stylex.props(feedbackStyles.label, hideLabel && feedbackStyles.hiddenLabel)}
        htmlFor={inputId}
      >
        {label}
      </Field.Label>
      {children}
      <Field.Error {...stylex.props(feedbackStyles.error)} match={!isValid}>
        {errors.join(', ')}
      </Field.Error>
    </Field.Root>
  );
}

import type {ComponentProps} from 'react';

export function formProps(form: {
  handleSubmit(): Promise<unknown>;
}): Pick<ComponentProps<'form'>, 'noValidate' | 'onSubmit'> {
  return {
    noValidate: true,
    onSubmit(event) {
      event.preventDefault();
      void form.handleSubmit();
    },
  };
}

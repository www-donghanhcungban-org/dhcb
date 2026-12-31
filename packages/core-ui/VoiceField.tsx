import {
  useCallback,
  useContext,
  useState,
  type ComponentPropsWithRef,
  type FocusEvent,
} from 'react'
import { VoiceContext, type VoiceTarget, type Group, type Field } from './voiceContext'
type Options = Pick<VoiceTarget, 'lang' | 'fixed' | 'onText'> & {
  group: Group
  scope?: string
  busy?: boolean
  onTyped?: () => void
}
type Props = Options &
  (
    | ({ area: true } & Omit<ComponentPropsWithRef<'textarea'>, 'onChange' | 'lang'>)
    | ({ area?: false } & Omit<ComponentPropsWithRef<'input'>, 'onChange' | 'lang'>)
  )

export function VoiceField({ group, scope, busy, onTyped, onText, lang, fixed, ...props }: Props) {
  const config = useContext(VoiceContext)
  const [active, setActive] = useState<{ field: Field; scope?: string }>()
  const dismiss = useCallback(() => setActive(undefined), [])
  const allowed =
    config?.enabled(group) &&
    !busy &&
    !props.disabled &&
    !props.readOnly &&
    (props.area || !props.type || props.type === 'text' || props.type === 'search')
  function focus(e: FocusEvent<Field>) {
    if (allowed) setActive({ field: e.currentTarget, scope })
  }
  function change(value: string) {
    onText(value)
    onTyped?.()
  }
  const element = () => {
    if (props.area) {
      const { area, ...attributes } = props
      void area
      return (
        <textarea
          {...attributes}
          onFocus={(e) => {
            attributes.onFocus?.(e)
            focus(e)
          }}
          onChange={(e) => change(e.target.value)}
        />
      )
    }
    const { area, ...attributes } = props
    void area
    return (
      <input
        {...attributes}
        onFocus={(e) => {
          attributes.onFocus?.(e)
          focus(e)
        }}
        onChange={(e) => change(e.target.value)}
      />
    )
  }
  return (
    <>
      {element()}
      {config && allowed && active && active.scope === scope && (
        <config.Control
          key={scope}
          field={active.field}
          value={String(props.value ?? '')}
          lang={lang}
          fixed={fixed}
          onText={onText}
          dismiss={dismiss}
        />
      )}
    </>
  )
}

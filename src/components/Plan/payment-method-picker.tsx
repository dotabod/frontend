import { Bitcoin, CreditCard, Wallet } from 'lucide-react'
import Link from 'next/link'

import { ChoiceGroup } from './choice-group'
import { providers } from './payment-method-note'
import { isMethodEnabled } from './resolve-payment-method'
import type { PaymentMethod, PaymentOptions, Selection } from './resolve-payment-method'
import { useRussianPaymentHelp } from './use-russian-payment-help'

interface PaymentMethodPickerProps {
  selection: Selection
  onChange: (method: PaymentMethod) => void
  options: PaymentOptions
  disabled: boolean
  locale?: string | null
}

const methods = [
  { icon: <CreditCard size={16} aria-hidden />, label: 'Card', value: 'card' },
  { icon: <Wallet size={16} aria-hidden />, label: 'PayPal', value: 'paypal' },
  { icon: <Bitcoin size={16} aria-hidden />, label: 'Crypto', value: 'crypto' },
] as const

const cardHelp = function cardHelp(russian: boolean, options: PaymentOptions) {
  const alternatives: string[] = []
  if (options.paypalEnabled) {
    alternatives.push('PayPal')
  }
  if (options.cryptoEnabled) {
    alternatives.push('Crypto')
  }
  if (russian) {
    const guidance =
      alternatives.length > 0
        ? `Выберите ${alternatives.join(' или ')} выше, если этот способ доступен в вашей стране.`
        : 'Сейчас можно оплатить только картой.'
    return {
      detail: `Stripe может отклонить карту российского банка. ${guidance}${options.paypalEnabled ? ' У PayPal тоже есть региональные ограничения.' : ''}`,
      title: 'Не получается оплатить картой?',
    }
  }
  const guidance =
    alternatives.length > 0
      ? `Select ${alternatives.join(' or ')} above if available in your region.`
      : 'Card is the only payment method currently offered.'
  return {
    detail: `Stripe may decline a card based on its bank or country of issue. ${guidance}`,
    title: 'Can’t pay by card?',
  }
}

const paymentHelp = function paymentHelp(
  selection: Selection,
  russian: boolean,
  options: PaymentOptions,
) {
  const { method, period } = selection
  if (method === 'card') {
    return cardHelp(russian, options)
  }
  if (method === 'paypal') {
    const paymentTerm =
      period === 'lifetime'
        ? 'Оплата разовая, без продления.'
        : 'Подписка продлевается автоматически. Пробного периода нет.'
    return {
      detail: russian
        ? `Проверьте сумму в PayPal перед подтверждением. ${paymentTerm}`
        : 'Check the total and funding source in your PayPal account before approving the payment.',
      title: russian ? 'Как оплатить через PayPal?' : 'How does PayPal work?',
    }
  }
  return {
    detail: russian
      ? 'Проверьте сумму, валюту и сеть в счёте NOWPayments перед переводом. Автоматических списаний нет.'
      : 'Check the amount, currency and network on your NOWPayments invoice before sending a payment.',
    title: russian ? 'Как оплатить криптовалютой?' : 'How do I pay with crypto?',
  }
}

const PaymentMethodPicker = ({
  selection,
  onChange,
  options,
  disabled,
  locale,
}: PaymentMethodPickerProps) => {
  const russian = useRussianPaymentHelp(locale)
  const enabled = methods.filter((option) => isMethodEnabled(option.value, options))
  const help = paymentHelp(selection, russian, options)
  const { method } = selection
  return (
    <>
      {enabled.length > 1 ? (
        <ChoiceGroup<PaymentMethod>
          legend='Payment method'
          hint={`via ${providers[method]}`}
          options={enabled}
          value={method}
          onChange={onChange}
          disabled={disabled}
        />
      ) : (
        <div className='mt-5 flex items-center gap-2 text-sm font-medium text-gray-200'>
          <CreditCard size={16} aria-hidden /> Card via Stripe
        </div>
      )}
      <details
        className='mt-1 text-sm leading-5 text-gray-300'
        lang={russian ? 'ru' : 'en'}
        open={russian}
      >
        <summary className='w-fit cursor-pointer rounded-sm py-1.5 text-purple-300 hover:text-purple-200 focus-visible:outline-2 focus-visible:outline-purple-200'>
          {help.title}
        </summary>
        <p className='m-0!'>{help.detail}</p>
        <Link
          href='/contact'
          prefetch={false}
          className='inline-block py-1 text-purple-300! underline underline-offset-2 focus-visible:outline-purple-200'
        >
          {russian ? 'Связаться с поддержкой' : 'Contact support'}
        </Link>
      </details>
    </>
  )
}

export default PaymentMethodPicker

import { useState } from 'react'
import { useCommerce, type CatalogProduct } from '@/lib/commerce'
import { rankServices, type Need } from '@/lib/salesGuide'
import { discountSavings, validDiscount } from '@/lib/discounts'
import { paymentTerms, type PaymentMonths } from '@/lib/installments'

// Both views edit the same quote. A new customer gets a fresh component and quote.
export function useCallQuote(projectId: string, demo: boolean) {
  const [revision, setRevision] = useState(0)
  const catalog = useCommerce<CatalogProduct[]>(projectId, demo, '/catalog', revision)
  const [answers, setAnswers] = useState<Need[]>([])
  const [dialogue, setDialogue] = useState('')
  const [selected, setSelected] = useState('')
  const [discount, setDiscount] = useState(0)
  const [reason, setReason] = useState('')
  const [months, setMonths] = useState<PaymentMonths>(1)
  const ranked = rankServices(catalog.data || [], answers)
  const packages = ranked.filter((r) => r.product.is_package)
  const services = ranked.filter((r) => !r.product.is_package && r.matches.length)
  const chosen = packages.find((r) => r.product.id === selected)
  const product = chosen?.product
  const principal =
    product && validDiscount(discount)
      ? product.price_ore - discountSavings(product.price_ore, discount)
      : 0
  const priceOk = principal >= months && (product?.payment_terms?.includes(months) ?? true)
  function choose(id: string) {
    if (id === selected) return
    const item = packages.find((r) => r.product.id === id)?.product
    setSelected(id)
    setMonths(paymentTerms.find((m) => item?.payment_terms?.includes(m)) ?? 1)
    setDiscount(0)
    setReason('')
  }
  function toggle(label: Need) {
    setAnswers((a) => (a.includes(label) ? a.filter((x) => x !== label) : [...a, label]))
  }
  return {
    catalog,
    setRevision,
    answers,
    dialogue,
    setDialogue,
    toggle,
    selected,
    choose,
    discount,
    setDiscount,
    reason,
    setReason,
    months,
    setMonths,
    packages,
    services,
    chosen,
    product,
    principal,
    priceOk,
  }
}
export type CallQuote = ReturnType<typeof useCallQuote>

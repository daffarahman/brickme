import {
  customPart,
  maxDimension,
  rectangular,
  type Category,
  type Rectangular,
  type Paint,
} from './model.ts'
import type { Studio } from './scene.ts'

export function customSize(
  studio: Studio,
  color: () => Paint,
  choose: (part: ReturnType<typeof customPart>) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#custom-dialog')!
  const form = document.querySelector<HTMLFormElement>('#custom-form')!
  const types = form.querySelectorAll<HTMLButtonElement>('[data-type]')
  const fields = [...form.querySelectorAll('input')]
  const hint = document.getElementById('size-hint')!
  const preview = form.querySelector('canvas')!
  const submit = form.querySelector<HTMLButtonElement>('#use-custom')!
  let category: Rectangular = 'Bricks'
  const sizes = new Map<Rectangular, number[]>()

  for (const field of fields) {
    field.min = '1'
    field.max = String(maxDimension)
    field.step = '1'
  }
  function update() {
    for (const field of fields) field.setAttribute('aria-invalid', String(!field.validity.valid))
    const invalid = fields.some((field) => !field.validity.valid)
    hint.textContent = invalid
      ? 'Enter whole numbers from 1 to ' + maxDimension + '.'
      : 'Use 1–' + maxDimension + ' per field. Three plates equal one brick.'
    hint.classList.toggle('error', invalid)
    preview.classList.toggle('invalid', invalid)
    submit.disabled = invalid
    if (invalid) return
    const [w, d, h] = fields.map((field) => field.valueAsNumber)
    studio.customPreview(customPart(category, w, d, h), color(), preview)
  }
  function show(categoryToShow: Rectangular) {
    category = categoryToShow
    const values = sizes.get(category) ?? [4, 2, category === 'Bricks' ? 3 : 1]
    fields.forEach((field, i) => (field.value = String(values[i])))
    for (const button of types) button.setAttribute('aria-pressed', String(button.dataset.type === category))
    submit.textContent = 'Use ' + category.slice(0, -1).toLowerCase()
    update()
  }
  for (const button of types)
    button.onclick = () => {
      if (!submit.disabled)
        sizes.set(
          category,
          fields.map((field) => field.valueAsNumber),
        )
      show(button.dataset.type as Rectangular)
    }
  form.oninput = update
  form.onsubmit = (event) => {
    event.preventDefault()
    if (!form.checkValidity()) return
    const values = fields.map((field) => field.valueAsNumber)
    sizes.set(category, values)
    const [w, d, h] = values
    dialog.close()
    choose(customPart(category, w, d, h))
  }
  document.getElementById('close-custom')!.onclick = () => dialog.close()
  return (current: Category) => {
    show(rectangular.find((c) => c === current) ?? 'Bricks')
    dialog.showModal()
  }
}

import { colors, type Paint } from './model.ts'

// The building tool and the baseplate have independent selections.
export function palette(container: HTMLElement, choose: (paint: Paint) => void) {
  const buttons = new Map<Paint, HTMLButtonElement>()
  for (const color of Object.keys(colors) as Paint[]) {
    const dot = document.createElement('button')
    dot.title = color
    dot.setAttribute('aria-label', color)
    dot.style.setProperty('--swatch', colors[color])
    if (['White', 'Cloud', 'Lime', 'Yellow', 'Tan'].includes(color))
      dot.style.setProperty('--check', '#334156')
    dot.innerHTML = '<i data-lucide="check"></i>'
    dot.onclick = () => choose(color)
    container.append(dot)
    buttons.set(color, dot)
  }
  return (selected?: Paint) => {
    for (const [color, button] of buttons) button.setAttribute('aria-pressed', String(selected === color))
  }
}

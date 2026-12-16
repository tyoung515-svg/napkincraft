import { context, instructions, selectedApp, cleanReply } from './agent.js'
import { dims } from '../src/design.js'

export function makeExchange(project, design, request, mode) {
  const app = selectedApp(mode)
  const code = crypto.randomUUID().slice(0, 8)
  const data = context(project, design, request)
  data.chat = data.chat.slice(-4).map(([role, text]) => [role, (text || '').slice(0, 750)])
  const prompt = [
    'Help me with this Napkincraft project. ' + instructions,
    'Reply with a single JSON object in one copyable code block. Include the field "requestId":"' +
      code +
      '" in that object, along with message and any design. Treat the chat history below as context only.',
    'Current request and design in mm',
    JSON.stringify(data)
  ].join('\n\n')
  if (prompt.length > 60000)
    throw Error('Too many sketch points for a text share. Please simplify the marks.')
  return { app, code, request, prompt }
}

export function parseReply(exchange, raw) {
  if (raw.length > 65000) throw Error('Please paste just the reply, under 65,000 characters.')
  const start = raw.indexOf('{'),
    end = raw.lastIndexOf('}')
  if (start === -1 && /^\s*https?:/i.test(raw))
    throw Error('That is a link. Copy the reply text or code block in the AI app, then tap Paste reply.')
  if (start === -1 && exchange.request.intent === 'chat' && raw.trim())
    return { message: raw.trim().slice(0, 5000) }
  let data
  try {
    data = JSON.parse(raw.slice(start, end + 1))
  } catch {
    throw Error('Copy the full JSON block from the reply, including the braces.')
  }
  if (data?.requestId !== exchange.code)
    throw Error('This reply belongs to a different request or is missing its ID. Use the latest prompt.')
  return cleanReply(data, exchange.request.intent === 'chat')
}

let panel, current, update
export function syncExchange(state, callback) {
  update = callback
  if (!state.exchange) {
    current = null
    panel?.remove()
    panel = null
    window.Nap?.takeReply?.()
    return
  }
  if (panel && current?.code === state.exchange.code) return
  current = state.exchange
  panel = document.createElement('dialog')
  panel.id = 'exchange'
  panel.innerHTML = `<h2></h2>
    <p class="explain"></p>
    <label class="include-photo" hidden><input type="checkbox" id="include-photo">Attach this photo with my marks<img alt="Photo to share"></label>
    <details><summary>Review shared text</summary><pre></pre></details>
    <div class="row"><button id="share-app" class="solid"></button><button id="copy-prompt">Copy prompt</button></div>
    <p>Send it there. Then share the reply text to <strong>Napkincraft</strong> or copy the code block and return here.</p>
    <button id="paste-reply">Paste reply</button>
    <textarea aria-label="AI reply" maxlength="65000" spellcheck="false" placeholder="Or paste the reply here…"></textarea>
    <div id="review" role="status"></div>
    <div class="row"><button id="stop-share">Cancel</button><button class="solid" id="apply-reply" disabled>Review reply</button></div>`
  const find = (s) => panel.querySelector(s)
  const name = current.app.label,
    chat = current.request.intent === 'chat'
  find('h2').textContent = (chat ? 'Ask ' : 'Work with ') + name
  find('.explain').textContent =
    'Share your message, up to four recent chat entries, the design and sketch coordinates with ' +
    name +
    '. ' +
    (chat ? 'Ask only keeps the part unchanged.' : 'Review the change before building.')
  find('pre').textContent = current.prompt
  const open = find('#share-app')
  open.textContent = 'Open ' + name
  if (current.request.photo) {
    find('.include-photo').hidden = false
    find('.include-photo img').src = current.request.image
    find('.explain').textContent += ' If the app drops the text, use Copy prompt.'
  }
  open.onclick = () =>
    window.Nap.share(
      current.app.id,
      current.prompt,
      find('#include-photo').checked && current.request.photo ? current.request.image.split(',')[1] : ''
    )
  find('#copy-prompt').onclick = () => window.Nap.copyPrompt(current.prompt)
  find('#paste-reply').onclick = () => window.Nap.pasteReply()
  const text = find('textarea'),
    review = find('#review'),
    apply = find('#apply-reply')
  text.oninput = () => {
    apply.disabled = true
    apply.textContent = 'Review reply'
    review.textContent = ''
    if (!text.value.trim()) return
    try {
      const reply = parseReply(current, text.value)
      const change = reply.design || reply.color
      apply.textContent = change ? 'Build revision' : 'Add to chat'
      review.textContent = [
        reply.message,
        reply.design ? reply.design.shape + ' · ' + dims(reply.design) : null,
        reply.color,
        change ? '' : 'No model changes'
      ]
        .filter(Boolean)
        .join('\n')
      apply.disabled = false
    } catch (e) {
      review.textContent = e.message
    }
  }
  apply.onclick = () => update({ action: 'receive', text: text.value })
  find('#stop-share').onclick = () => update({ action: 'cancel-share' })
  panel.oncancel = (e) => {
    e.preventDefault()
    find('#stop-share').click()
  }
  document.body.append(panel)
  panel.showModal()
  window.receiveNapkinReply()
}
export function receive() {
  const raw = window.Nap?.takeReply?.()
  if (!panel || !raw) return
  const area = panel.querySelector('textarea')
  area.value = raw
  area.oninput()
  panel.querySelector('#review').scrollIntoView({ block: 'nearest' })
}
export function showError(message) {
  if (panel) panel.querySelector('#review').textContent = message
}

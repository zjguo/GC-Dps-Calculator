import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'

const target = document.getElementById('app')!
target.replaceChildren() // drop the plain-HTML description shown before the app loads
const app = mount(App, { target })

export default app

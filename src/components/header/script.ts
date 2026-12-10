import { Logger } from "library/lib/services/logger";
import { Translations, Translator } from "library/lib-fe/services/translator";
import { State } from "library/lib-fe/services/state";
import mainStyles from '../../styles/style.css?inline';
import componentStyles from './styles.css?inline';
import templateHtml from './doc.html?raw';
import { APP_NAME, COMPONENT_LOGIN_FORM } from "../../util/constants";
import { emitDialogEvent } from "library/lib-fe/helper/dom";

const template: HTMLTemplateElement = document.createElement('template');
const componentName: string = "si-header";

template.innerHTML = /*html*/`
<style>
  ${mainStyles}
  ${componentStyles}
</style>

${templateHtml}
`;

class Component extends HTMLElement {
  #shadow: ShadowRoot;
  private l: Logger;
  private t: Translator;
  private s: State;

  private textElements: Record<string, HTMLElement> = {};
  private translations: Record<string, Translations> = {};

  private boundLoginAction: () => Promise<void>;
  private boundLogoutAction: () => Promise<void>;

  private loginBtn: HTMLButtonElement | null = null;
  private logoutBtn: HTMLButtonElement | null = null;

  constructor() {
    super();

    this.#shadow = this.attachShadow({ mode: 'open' });

    template.shadowRootDelegatesFocus = true; // focused can be delegated within the component from the outside
    this.#shadow.appendChild(template.content.cloneNode(true));

    this.l = Logger.getInstance();
    this.t = Translator.getInstance();
    this.s = State.getInstance(APP_NAME);

    this.boundLoginAction = this.loginAction.bind(this);
    this.boundLogoutAction = this.logoutAction.bind(this);
  }

  static get observedAttributes() { return ['label', 'data', 'i18n']; }

  get data() { return JSON.parse(this.getAttribute('data') ?? "{}"); }
  get label() { return this.getAttribute('label'); }
  get i18n() { return this.getAttribute('i18n'); }

  set data(value: string) { this.setAttribute('data', value); }
  set label(value: string | null) { this.setAttribute('label', value ?? ""); }
  set i18n(value: string | null) { this.setAttribute('i18n', value ?? 'en'); }

  attributeChangedCallback(name: string, oldVal: string | null, newVal: string) {
    this.l.debug(`---> attributeChangedCallback(${name}, ${oldVal}, ${newVal})`, componentName);
    if (oldVal == newVal) return;
    switch (name) {
      case 'i18n':
        if (!this.isConnected) return;
        if (oldVal) this.t?.unregisterElementsForTranslations(oldVal, this.textElements);
        this.t?.registerElementsForTranslations(newVal, this.textElements, this.translations);
        break;
      default:
        break;
    }
  }
  connectedCallback() {
    Object.keys(this.translations).forEach((t: string) => {
      const el: HTMLElement | null = this.#shadow.getElementById(t);
      if (!el) return;

      this.textElements[t] = el;
    });

    if (this.i18n && this.t) this.t.registerElementsForTranslations(this.i18n, this.textElements, this.translations);

    this.loginBtn = this.#shadow.querySelector("button#login");
    this.loginBtn?.addEventListener("click", this.boundLoginAction);
    this.logoutBtn = this.#shadow.querySelector("button#logout");
    this.logoutBtn?.addEventListener("click", this.boundLogoutAction);
  }
  disconnectedCallback() {
    if (this.i18n && this.t) this.t.unregisterElementsForTranslations(this.i18n, this.textElements);
    this.loginBtn?.removeEventListener("click", this.boundLoginAction);
    this.logoutBtn?.removeEventListener("click", this.boundLogoutAction);
  }
  adoptedCallback() {
  }

  async loginAction() {
    emitDialogEvent(
      this.#shadow,
      COMPONENT_LOGIN_FORM,
      {},
      () => { },
      () => { }
    );
  }

  async logoutAction() {

  }
}

window.customElements.define(componentName, Component);
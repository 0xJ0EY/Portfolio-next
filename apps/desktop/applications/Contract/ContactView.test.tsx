// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import i18next from "i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import dutch from "@/public/locales/nl/common.json";
import { createDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import ContactView from "./ContactView";

const Processed = "An email has been sent to my inbox!";
const Failed = "Your message couldn't be sent. Please try again, or send me an email directly.";

const Input = { name: 'Test', email: 'test@example.com', company: '', message: 'Hello!' };

describe("ContactView", () => {
  const fetch = vi.fn<typeof globalThis.fetch>();

  beforeEach(() => {
    fetch.mockReset();
    vi.stubGlobal("fetch", fetch);

    openView(createDesktop(), '/Applications/Contact.app', ContactView);
  });

  afterEach(async () => {
    await act(async () => { await i18next.changeLanguage('en'); });

    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function getInput(name: string): HTMLInputElement {
    return screen.getByPlaceholderText<HTMLInputElement>(name);
  }

  function getSubmitButton(): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>("button", { name: "Send" });
  }

  function fillIn(input: Partial<typeof Input>): void {
    for (const [name, value] of Object.entries(input)) {
      const placeholder = name.charAt(0).toUpperCase() + name.slice(1);
      fireEvent.change(getInput(placeholder), { target: { value } });
    }
  }

  async function submit(): Promise<void> {
    await act(async () => { fireEvent.click(getSubmitButton()); });
  }

  it("focuses the first field", () => {
    expect(document.activeElement).toBe(getInput('Name'));
  });

  it("starts with an empty form", () => {
    for (const name of ['Name', 'Email', 'Company', 'Message']) { expect(getInput(name).value).toBe(''); }
  });

  it("labels the fields", () => {
    expect(screen.getByLabelText('*Name:')).toBe(getInput('Name'));
    expect(screen.getByLabelText('*Email:')).toBe(getInput('Email'));
    expect(screen.getByLabelText('Company (optional):')).toBe(getInput('Company'));
    expect(screen.getByLabelText('*Message:')).toBe(getInput('Message'));
  });

  it("explains the form", () => {
    expect(screen.getByText('All messages will be forwarded straight to my personal inbox')).toBeDefined();
    expect(screen.getByText((_, element) => element?.textContent === '* = Required')).toBeDefined();
  });

  it("shows my email address in the selected language", async () => {
    const getParagraph = () => screen.getByRole("link", { name: "contact@joeyderuiter.me" }).closest("p")?.textContent;

    expect(getParagraph()).toBe('Email:\u00a0contact@joeyderuiter.me');
    expect(screen.getByText(/^I am currently not contracted/)).toBeDefined();

    await act(async () => { await i18next.changeLanguage('nl'); });

    expect(getParagraph()).toBe('E-mail:\u00a0contact@joeyderuiter.me');
    expect(screen.getByText(/^Momenteel ben ik niet contract gebonden/)).toBeDefined();
  });

  it.each(['name', 'email', 'message'])("can't be sent without the %s", (name) => {
    fillIn({ ...Input, [name]: '' });

    expect(getSubmitButton().disabled).toBe(true);
  });

  it("can only be sent when the required fields are filled in", () => {
    expect(getSubmitButton().disabled).toBe(true);

    fillIn({ name: Input.name, email: Input.email });
    expect(getSubmitButton().disabled).toBe(true);

    fillIn({ message: Input.message });
    expect(getSubmitButton().disabled).toBe(false);

    fillIn({ email: 'invalid' });
    expect(getSubmitButton().disabled).toBe(true);
  });

  it("sends the message and clears the form", async () => {
    fetch.mockResolvedValue(new Response());
    fillIn(Input);
    await submit();

    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/contact', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }));
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual(Input);

    expect(screen.getByText(Processed)).toBeDefined();
    expect(screen.queryByText(Failed)).toBeNull();

    for (const name of ['Name', 'Email', 'Company', 'Message']) {
      expect(getInput(name).value).toBe('');
      expect(getInput(name).disabled).toBe(false);
    }
  });

  it("sends the company", async () => {
    fetch.mockResolvedValue(new Response());
    fillIn({ ...Input, company: 'Example' });
    await submit();

    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({ ...Input, company: 'Example' });
    expect(getInput('Company').value).toBe('');
  });

  it("can't be changed or sent again while it is being sent", async () => {
    const { promise, resolve } = Promise.withResolvers<Response>();
    fetch.mockReturnValue(promise);
    fillIn(Input);
    await submit();

    for (const name of ['Name', 'Email', 'Company', 'Message']) { expect(getInput(name).disabled).toBe(true); }
    expect(getSubmitButton().disabled).toBe(true);

    await act(async () => { resolve(new Response()); });
    expect(getInput('Name').disabled).toBe(false);
  });

  it("doesn't reload the page when it is submitted", async () => {
    fetch.mockResolvedValue(new Response());
    fillIn(Input);

    await act(async () => { expect(fireEvent.submit(getSubmitButton())).toBe(false); });
  });

  describe.each([
    ["the server can't be reached", () => Promise.reject(new Error("offline"))],
    ["the server responds with an error", () => Promise.resolve(new Response(null, { status: 500 }))]
  ])("when %s", (_, respond) => {
    beforeEach(async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fetch.mockImplementationOnce(respond);

      fillIn(Input);
      await submit();
    });

    it("shows an error and keeps the message", () => {
      expect(screen.getByRole("alert").textContent).toBe(Failed);
      expect(screen.queryByText(Processed)).toBeNull();

      expect(getInput('Message').value).toBe(Input.message);
      expect(getInput('Message').disabled).toBe(false);
    });

    it("can be sent again", async () => {
      fetch.mockResolvedValue(new Response());
      await submit();

      expect(screen.queryByText(Failed)).toBeNull();
      expect(screen.getByText(Processed)).toBeDefined();
    });

    it("hides the error while it is sent again", async () => {
      const { promise, resolve } = Promise.withResolvers<Response>();
      fetch.mockReturnValue(promise);
      await submit();
      expect(screen.queryByRole("alert")).toBeNull();

      await act(async () => { resolve(new Response()); });
    });
  });

  it("shows the error in Dutch", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetch.mockResolvedValue(new Response(null, { status: 500 }));
    i18next.addResourceBundle('nl', 'common', dutch);

    fillIn(Input);
    await submit();
    await act(async () => { await i18next.changeLanguage('nl'); });

    expect(screen.getByRole("alert").textContent).toBe(dutch.contact.failed);
  });

  it("can be corrected after submitting an invalid email", async () => {
    fillIn({ ...Input, email: 'invalid' });
    fireEvent.submit(getSubmitButton());

    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText("Please enter a valid email.")).toBeDefined();
    expect(getInput('Email').disabled).toBe(false);

    fetch.mockResolvedValue(new Response());
    fillIn({ email: Input.email });
    await submit();

    expect(fetch).toHaveBeenCalledOnce();
    expect(screen.queryByText("Please enter a valid email.")).toBeNull();
  });
});

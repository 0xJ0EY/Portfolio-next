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

    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/contact', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual(Input);

    expect(screen.getByText(Processed)).toBeDefined();
    expect(screen.queryByText(Failed)).toBeNull();
    expect(getInput('Message').value).toBe('');
    expect(getInput('Message').disabled).toBe(false);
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

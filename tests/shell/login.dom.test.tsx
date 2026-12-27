import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ signIn: vi.fn(), push: vi.fn(), next: "/tasks" }));

vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signInWithPassword: mocks.signIn } }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ next: mocks.next }),
}));

import LoginPage from "@/app/login/page";

const submit = async () => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-value" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in" })); });
};

beforeEach(() => {
  vi.clearAllMocks();
  render(<LoginPage />);
});

describe("the sign-in page", () => {
  it("signs in and goes where you were headed", async () => {
    mocks.signIn.mockResolvedValue({ error: null });
    await submit();
    expect(mocks.signIn).toHaveBeenCalledWith({ email: "a@example.com", password: "test-value" });
    expect(mocks.push).toHaveBeenCalledWith("/tasks");
  });

  it("announces a refusal and lets you try again", async () => {
    mocks.signIn.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("Invalid login credentials");
    expect((screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled).toBe(false);
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

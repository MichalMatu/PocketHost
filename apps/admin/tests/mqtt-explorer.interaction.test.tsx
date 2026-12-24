import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MqttExplorerPanel } from "@/app/termux/mqtt-explorer-panel"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it("does not connect or publish on mount and only sends explicit typed commands", async () => {
  const id = "a".repeat(32)
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const input = JSON.parse(String(init?.body))
    const body = JSON.parse(input.content)
    expect(input.action).toBe("mqtt-explorer")
    if (input.name === "subscribe") return { ok: true, json: async () => ({ version: 1, id, filter: body.filter, state: "listening", messages: [], dropped: 0 }) }
    if (input.name === "publish") {
      expect(body).toEqual({topic:"demo/cmd",payload:"ON",qos:0,retain:false})
      return { ok: true, json: async () => ({version:1,published:true,topic:body.topic,qos:0,retain:false}) }
    }
    throw Error("unexpected")
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MqttExplorerPanel available />)
  expect(fetcher).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText("Topic"), {target:{value:"demo/cmd"}})
  fireEvent.change(screen.getByLabelText("Payload"), {target:{value:"ON"}})
  fireEvent.click(screen.getByRole("button",{name:"Publish",exact:true}))
  await screen.findByText(/Sent · QoS 0/)
  fireEvent.click(screen.getByRole("button",{name:"Subscribe",exact:true}))
  await screen.findByRole("button",{name:"Disconnect"})
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it("blocks subscribe and publish while the broker is stopped", () => {
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  render(<MqttExplorerPanel available={false} />)
  fireEvent.change(screen.getByLabelText("Topic"), {target:{value:"demo/cmd"}})
  expect((screen.getByRole("button",{name:"Subscribe",exact:true}) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button",{name:"Publish",exact:true}) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher).not.toHaveBeenCalled()
})

it("switches to an external private broker without starting the local service or making automatic requests", async () => {
  const target = {host:"192.168.0.50",port:1883}
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const input = JSON.parse(String(init?.body))
    const body = JSON.parse(input.content)
    expect(input.name).toBe("subscribe")
    expect(body).toEqual({filter:"#",qos:0,target})
    return {ok:true,json:async()=>({version:1,id:"b".repeat(32),filter:"#",state:"listening",messages:[],dropped:0,target})}
  })
  vi.stubGlobal("fetch",fetcher)
  render(<MqttExplorerPanel available={false} />)
  expect(screen.getByRole("button",{name:"Local broker"}).getAttribute("aria-pressed")).toBe("true")
  fireEvent.click(screen.getByRole("button",{name:"External broker"}))
  expect(screen.getByRole("button",{name:"External broker"}).getAttribute("aria-pressed")).toBe("true")
  fireEvent.change(await screen.findByLabelText("Broker IPv4"),{target:{value:"8.8.8.8"}})
  expect((screen.getByRole("button",{name:"Subscribe",exact:true}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(screen.getByLabelText("Broker IPv4"),{target:{value:target.host}})
  expect(fetcher).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button",{name:"Subscribe",exact:true}))
  await screen.findByRole("button",{name:"Disconnect"})
  expect((screen.getByLabelText("Broker IPv4") as HTMLInputElement).disabled).toBe(true)
  expect((screen.getByRole("button",{name:"Local broker"}) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText("Waiting for messages · 192.168.0.50:1883")).toBeTruthy()
  expect(fetcher).toHaveBeenCalledTimes(1)
})


it("bounds the stream, topics, and long payloads; filtering and clearing do not replace the viewport", async () => {
  const id = "c".repeat(32)
  const messages = Array.from({ length: 100 }, (_, i) => ({
    sequence: i + 1, time: "2026-12-15T10:00:00Z", topic: "demo/topic/" + i % 20,
    payload: "payload-" + i + " " + "x".repeat(1900), qos: 1, retain: false, truncated: false
  }))
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true, json: async () => ({ version: 1, id, filter: "#", state: "listening", messages: init?.method === "POST" ? [] : messages, dropped: 5 })
  }))
  vi.stubGlobal("fetch", fetcher)
  render(<MqttExplorerPanel available />)
  const stream = screen.getByRole("region", { name: "MQTT message stream" })
  expect(stream.classList.contains("h-48")).toBe(true)
  expect(stream.classList.contains("overflow-auto")).toBe(true)
  expect(screen.getByLabelText("Payload").classList.contains("field-sizing-fixed")).toBe(true)
  fireEvent.click(screen.getByRole("button", { name: "Subscribe", exact: true }))
  await waitFor(() => expect(within(stream).getAllByRole("row")).toHaveLength(101), { timeout: 5000 })
  expect(screen.getByRole("region", { name: "MQTT message stream" })).toBe(stream)
  expect(within(stream).getAllByRole("row")[1].textContent).toContain("payload-99")
  expect(within(stream).getByText(messages[99].payload).classList.contains("max-h-24")).toBe(true)
  const topics = screen.getByRole("group", { name: "Received topics" })
  expect(topics.classList.contains("h-16")).toBe(true)
  expect(topics.classList.contains("overflow-y-auto")).toBe(true)
  expect(within(topics).getAllByRole("button")).toHaveLength(21)
  expect(within(topics).getAllByRole("button").every(button => button.classList.contains("min-h-9"))).toBe(true)
  fireEvent.click(within(topics).getByRole("button", { name: "demo/topic/19", exact: true }))
  expect(within(stream).getAllByRole("row")).toHaveLength(6)
  fireEvent.click(screen.getByRole("button", { name: "Clear" }))
  expect(within(stream).getAllByRole("row")).toHaveLength(1)
  expect(screen.getByRole("region", { name: "MQTT message stream" })).toBe(stream)
})

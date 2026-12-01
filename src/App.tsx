import React from 'react';
import { Layout } from './HUD/Layout/Layout';
import { port, isDev } from './api/api';
import ActionManager, { ConfigManager } from './api/actionManager';
import api, { Match } from './api';
import io from "socket.io-client";
const socket = io(isDev ? `localhost:${port}` : '/');
export { socket };

socket.on("update", (data: any) => {
	console.log(data);
})

export const actions = new ActionManager();
export const configs = new ConfigManager();

export const hudIdentity = {
	name: '',
	isDev: false
};


type ViewType = "game" | "draft" | null;

class App extends React.Component<{}, { view: ViewType; match: Match; showAvatars: boolean }> {
	private lastActionAt: Record<string, number> = {};
	private readonly actionDebounceMs = 220;
	private lastViewActionAt: Record<Exclude<ViewType, null>, number> = {
		game: 0,
		draft: 0,
	};

	// Maps a `shud_action` value (from panel.json action inputs) to a HUD view.
	// SHUD block links look like:
	//   ...index.html?shud_action=viewType&shud_action_value=draft
	private static readonly ACTION_VIEW_MAP: Record<string, Exclude<ViewType, null>> = {
		viewType_draft: "draft",
		viewType_game: "game",
		togglePicks: "draft",
		toggleVisibility: "game",
	};

	constructor(props: {}) {
		super(props);
		this.state = {
			view: "game",
			match: null,
			showAvatars: false,
		}
	}

	/**
	 * Applies a HUD block action passed via URL query params. SHUD generates
	 * such links for panel.json action inputs (see its hud-blocks detection),
	 * e.g. `?shud_action=viewType&shud_action_value=draft`.
	 * SHUD itself does not forward `shud_action` to the HUD over the socket, so
	 * the HUD has to honor it directly to open the requested block on load.
	 * Returns the resolved view, or null when no actionable param is present.
	 */
	private resolveUrlActionView(): ViewType {
		try {
			const params = new URLSearchParams(window.location.search);
			const action = String(params.get("shud_action") || "").trim();
			if (!action) return null;
			const value = String(params.get("shud_action_value") || "").trim();

			// Prefer an exact `action_value` match, then fall back to the action name.
			return (
				App.ACTION_VIEW_MAP[`${action}_${value}`] ??
				App.ACTION_VIEW_MAP[action] ??
				null
			);
		} catch {
			return null;
		}
	}


	componentDidMount() {
		const href = window.location.href;

		// Open the requested HUD block directly when launched from a SHUD block
		// link (e.g. `?shud_action=viewType&shud_action_value=draft`).
		const urlView = this.resolveUrlActionView();
		if (urlView) {
			this.setState({ view: urlView });
		}

		socket.emit("started");
		let isDev = false;
		let name = '';
		if (href.indexOf('/huds/') === -1) {
			isDev = true;
			name = (Math.random() * 1000 + 1).toString(36).replace(/[^a-z]+/g, '').substr(0, 15);
			hudIdentity.isDev = true;
			// Temporary dev background for HUD layouting
			try {
				document.body.classList.add('hud-dev-bg');
			} catch {}
		} else {
			const segment = href.substr(href.indexOf('/huds/') + 6);
			name = segment.substr(0, segment.lastIndexOf('/'));
			hudIdentity.name = name;
			// Ensure the dev background is not enabled when running as a packaged HUD
			try {
				document.body.classList.remove('hud-dev-bg');
			} catch {}
		}

		socket.on("readyToRegister", () => {
			socket.emit("register", name, isDev, 'all');
		});

		// Active match branding (team names/logos) WITHOUT waiting for GSI.
		// This is the same mechanism used by cs2-react-hud-main2:
		// - relay emits socket event "match" whenever current match changes
		// - HUD can fetch /api/match/current for the full payload
		const refreshMatch = () => {
			api.match
				.getCurrent()
				.then((match) => {
					this.setState({ match: match || null });
				})
				.catch(() => {
					this.setState({ match: null });
				});
		};
		socket.on('match', refreshMatch);
		refreshMatch();
		socket.on(`hud_config`, (data: any) => {
			configs.save(data);
		});
		socket.on(`hud_action`, (data: any) => {
			actions.execute(data.action, data.data);
		});
		socket.on('keybindAction', (action: string) => {
			actions.execute(action);
		});

		socket.on("refreshHUD", () => {
			try {
				(window.top || window).location.reload();
			} catch {
				window.location.reload();
			}
		});

		const debouncedAction = (action: string, fn: () => void) => {
			const now = Date.now();
			const last = this.lastActionAt[action] || 0;
			if (now - last < this.actionDebounceMs) return;
			this.lastActionAt[action] = now;
			fn();
		};

		// IMPORTANT: For this HUD we don't want "press again to hide".
		// If the requested view is already active, ignore the action.

		const handleViewAction = (actionName: string, view: Exclude<ViewType, null>) => {
			debouncedAction(actionName, () => {
				const now = Date.now();
				// Extra protection: if different action names map to the same view and arrive back-to-back.
				if (now - this.lastViewActionAt[view] < this.actionDebounceMs) return;
				this.lastViewActionAt[view] = now;
				// Idempotent show: repeated press keeps the same screen.
				// (No "toggle off" on repeated press.)
				this.setState((s) => (s.view === view ? s : { ...s, view }));
			});
		};

		// Dota2-like actions: `viewType` switches between HUD blocks
		// (picks & bans = "draft", game = "game"). Each value maps to its
		// own view, so debounce by the target view, not by the action name.
		actions.on("viewType", (type: ViewType) => {
			if (type !== "game" && type !== "draft") return;
			const now = Date.now();
			if (now - this.lastViewActionAt[type] < this.actionDebounceMs) return;
			this.lastViewActionAt[type] = now;
			this.setState((s) => (s.view === type ? s : { ...s, view: type }));
		});

		// Dota2-like actions: pressing the same key toggles that view on/off.
		actions.on("game", () => handleViewAction("game", "game"));
		actions.on("draft", () => handleViewAction("draft", "draft"));

		// Backward-compatible aliases (keep existing manager buttons / old binds)
		actions.on("toggleVisibility", () => handleViewAction("toggleVisibility", "game"));
		actions.on("togglePicks", () => handleViewAction("togglePicks", "draft"));

		// Independent overlay toggle
		actions.on("toggleAvatars", () => {
			debouncedAction("toggleAvatars", () => {
				this.setState((s) => ({ ...s, showAvatars: !s.showAvatars }));
			});
		});
	}

	render() {
		return (
			<Layout view={this.state.view} match={this.state.match} showAvatars={this.state.showAvatars} />
		);
	}

}
export default App;

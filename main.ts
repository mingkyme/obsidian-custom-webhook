import { App, Notice, Plugin, PluginSettingTab, Setting, TFile, MarkdownView, requestUrl } from 'obsidian';

// Remember to rename these classes and interfaces!

interface MyPluginSettings {
	apiUrl: string;
	apiKey: string;
	enableApiOnSave: boolean;
}

const DEFAULT_SETTINGS: MyPluginSettings = {
	apiUrl: 'http://example.com/api',
	apiKey: '',
	enableApiOnSave: true
}

export default class MyPlugin extends Plugin {
	settings: MyPluginSettings;

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new SampleSettingTab(this.app, this));
		this.registerInterval(window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000));

		// Add manual API call command
		this.addCommand({
			id: 'manual-api-call',
			name: 'Send current file to API',
			editorCallback: async (editor, view) => {
				const file = view.file;
				if (file && file.extension === 'md') {
					await this.callApiOnModify(file);
					new Notice('File sent to API manually');
				} else {
					new Notice('No markdown file is currently active');
				}
			}
		});

		// Add ribbon icon for manual API call
		this.addRibbonIcon('send', 'Send to API', async () => {
			const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (activeView && activeView.file) {
				await this.callApiOnModify(activeView.file);
				new Notice('File sent to API manually');
			} else {
				new Notice('No markdown file is currently active');
			}
		});

		// Register event listener for file saves
		this.registerEvent(
			this.app.vault.on('modify', async (file) => {
				if (this.settings.enableApiOnSave && file instanceof TFile && file.extension === 'md') {
					await this.callApiOnModify(file);
				}
			})
		);

		// Register event listener for file deletion
		this.registerEvent(
			this.app.vault.on('delete', async (file) => {
				if (this.settings.enableApiOnSave && file instanceof TFile && file.extension === 'md') {
					await this.callApiOnDelete(file);
				}
			})
		);

		// Register event listener for file rename
		this.registerEvent(
			this.app.vault.on('rename', async (file, oldPath) => {
				if (this.settings.enableApiOnSave && file instanceof TFile && file.extension === 'md') {
					await this.callApiOnRename(file, oldPath);
				}
			})
		);
	}

	onunload() {

	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	async callApiOnModify(file: TFile) {
		if (!this.settings.apiUrl) {
			return;
		}

		try {
			const content = await this.app.vault.read(file);

			const requestBody = {
				event: 'modify',
				filename: file.name,
				filepath: file.path,
				content: content,
				timestamp: new Date().toISOString()
			};

			await this.sendApiRequest(requestBody, 'File modified');
		} catch (error) {
			console.error('Error calling API on modify:', error);
			new Notice('Error calling API on modify: ' + error.message);
		}
	}

	async callApiOnDelete(file: TFile) {
		if (!this.settings.apiUrl) {
			return;
		}

		try {
			const requestBody = {
				event: 'delete',
				filename: file.name,
				filepath: file.path,
				timestamp: new Date().toISOString()
			};

			await this.sendApiRequest(requestBody, 'File deleted');
		} catch (error) {
			console.error('Error calling API on delete:', error);
			new Notice('Error calling API on delete: ' + error.message);
		}
	}

	async callApiOnRename(file: TFile, oldPath: string) {
		if (!this.settings.apiUrl) {
			return;
		}

		try {
			const requestBody = {
				event: 'rename',
				filename: file.name,
				filepath: file.path,
				oldPath: oldPath,
				timestamp: new Date().toISOString()
			};

			await this.sendApiRequest(requestBody, 'File renamed');
		} catch (error) {
			console.error('Error calling API on rename:', error);
			new Notice('Error calling API on rename: ' + error.message);
		}
	}

	async sendApiRequest(requestBody: Record<string, any>, action: string) {
		const headers: Record<string, string> = {
			'Content-Type': 'application/json'
		};

		if (this.settings.apiKey) {
			headers['Authorization'] = `Bearer ${this.settings.apiKey}`;
		}

		try {
			const response = await requestUrl({
				url: this.settings.apiUrl,
				method: 'POST',
				headers: headers,
				body: JSON.stringify(requestBody)
			});

			if (response.status >= 200 && response.status < 300) {
				console.log(`API call successful for ${action}:`, requestBody.filepath || requestBody.oldPath);
			} else {
				console.error(`API call failed for ${action}:`, response.status);
				new Notice(`API call failed for ${action}: ${response.status}`);
			}
		} catch (error) {
			console.error(`API call error for ${action}:`, error);
			new Notice(`API call error for ${action}: ${error.message}`);
		}
	}
}


class SampleSettingTab extends PluginSettingTab {
	plugin: MyPlugin;

	constructor(app: App, plugin: MyPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName('Enable API calls on save')
			.setDesc('Call API whenever a markdown file is saved')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.enableApiOnSave)
				.onChange(async (value) => {
					this.plugin.settings.enableApiOnSave = value;
					await this.plugin.saveSettings();
					this.display();
				}));

		new Setting(containerEl)
			.setName('API URL')
			.setDesc('The URL to call when files are saved')
			.addText(text => text
				.setPlaceholder('https://api.example.com/webhook')
				.setValue(this.plugin.settings.apiUrl)
				.onChange(async (value) => {
					this.plugin.settings.apiUrl = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('API Key')
			.setDesc('Optional API key for authentication (sent as Bearer token)')
			.addText(text => text
				.setPlaceholder('your-api-key')
				.setValue(this.plugin.settings.apiKey)
				.onChange(async (value) => {
					this.plugin.settings.apiKey = value;
					await this.plugin.saveSettings();
				}));

		// API 테스트 버튼 추가
		if (this.plugin.settings.apiUrl) {
			new Setting(containerEl)
				.setName('Test API Connection')
				.setDesc('Send a test request to verify the API configuration')
				.addButton(button => button
					.setButtonText('Test API')
					.onClick(async () => {
						await this.testApiConnection();
					}));
		}

		// 수동 API 호출 버튼 추가
		if (this.plugin.settings.apiUrl) {
			new Setting(containerEl)
				.setName('Send Current File to API')
				.setDesc('Manually send the currently active markdown file to the API')
				.addButton(button => button
					.setButtonText('Send to API')
					.onClick(async () => {
						await this.sendCurrentFileToApi();
					}));
		}
	}

	async testApiConnection() {
		if (!this.plugin.settings.apiUrl) {
			new Notice('Please configure API URL first');
			return;
		}

		try {
			const testData = {
				test: true,
				timestamp: new Date().toISOString(),
				message: 'API connection test from Obsidian plugin'
			};

			const headers: Record<string, string> = {
				'Content-Type': 'application/json'
			};

			if (this.plugin.settings.apiKey) {
				headers['Authorization'] = `Bearer ${this.plugin.settings.apiKey}`;
			}

			const response = await requestUrl({
				url: this.plugin.settings.apiUrl,
				method: 'POST',
				headers: headers,
				body: JSON.stringify(testData)
			});

			if (response.status >= 200 && response.status < 300) {
				new Notice('✅ API connection successful!');
			} else {
				new Notice(`❌ API connection failed: ${response.status}`);
			}
		} catch (error) {
			new Notice(`❌ API connection error: ${error.message}`);
		}
	}

	async sendCurrentFileToApi() {
		if (!this.plugin.settings.apiUrl) {
			new Notice('Please configure API URL first');
			return;
		}

		const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (activeView && activeView.file && activeView.file.extension === 'md') {
			try {
				await this.plugin.callApiOnModify(activeView.file);
				new Notice('✅ File sent to API successfully!');
			} catch (error) {
				new Notice(`❌ Failed to send file to API: ${error.message}`);
			}
		} else {
			new Notice('❌ No markdown file is currently active');
		}
	}
}

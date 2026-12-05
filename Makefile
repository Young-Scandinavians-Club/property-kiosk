.PHONY: help lint format test typecheck ios android

.DEFAULT_GOAL := help

help:
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

lint: ## Run linter
	npm run -s lint

format: ## Format source files
	npm run -s format

typecheck: ## Run type checker
	npm run -s typecheck

test: ## Run tests
	npm run -s test

ios: ## Run the app in the iOS Simulator (checks/installs prerequisites first, macOS only)
	./scripts/run-ios.sh

android: ## Run the app in an Android Emulator in Lock Task Mode (checks/installs prerequisites first; KIOSK_LOCK=0 to skip locking)
	./scripts/run-android.sh

android-release: ## Build and install the RELEASE app (JS bundled, accepts over-the-air updates) on the connected tablet/emulator
	KIOSK_VARIANT=release ./scripts/run-android.sh

update: ## Publish the current JS/assets to the kiosks over the air (EAS Update, production channel). MSG="what changed"
	npx eas-cli update --channel production --message "$${MSG:-Kiosk update}"

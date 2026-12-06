# GitHub integration — private LAN

Settings → Platform → Git / GitHub is the canonical account and repository
workspace. Local panel checkout observations remain independent of remote access.
The connection accepts a GitHub fine-grained personal access token restricted
to the owner's selected repositories, with Contents read-only and Metadata
read-only. Connect verifies the account and accessible repository list before
saving the token in the existing app-private settings directory. The credential
is not added to Git, the shell credential store or a hosted application.
Disconnect removes the local configuration, not the remote GitHub token.

Page refresh reads local configuration only. Test connection reads the remote
account and repository list. Select a repository and branch to inspect directories
at the exact commit returned by GitHub; project markers are filenames, not
executed code. No repository write, clone, deployment, package installation,
webhook or background polling is performed. Public source imports retain their
existing path until the project import wizard is connected to this integration.

This uses the existing owner-approved trusted private LAN panel, not a public
admin endpoint or new authentication layer. The account and token are configured
by the owner. Never send the token through ChatGPT, Git tasks or repository files.

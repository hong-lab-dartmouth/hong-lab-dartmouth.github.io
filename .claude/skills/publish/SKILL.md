---
name: publish
description: Publish finished changes to honglab.bio through a pull request. Only runs when asked for by name.
disable-model-invocation: true
---

# Publish to honglab.bio

Merging into `main` puts the change on the public site within about a minute. Each step below that leaves this machine needs the person you are working with to have asked for it in this conversation.

1. Be on a branch, not `main`. Name it for the change (`people-add-first-last`, `gallery-spring-retreat`).

2. Run the `check-site` skill to the end. Do not go on with errors.

3. Read the whole diff (`git diff main...HEAD` plus anything unstaged) as a stranger would, because the repository and its history are public:

   - no personal email addresses, phone numbers or home addresses;
   - no patient information, no unpublished data or figures;
   - no secrets, tokens or private notes;
   - no files that do not belong to the site (exports, scratch files, `.screenshots/`).

4. Commit with a message that says what a visitor will see change, in a sentence. Check `git config user.email` first: it should be a GitHub no-reply address, not a personal one.

5. Push the branch and open a pull request into `main`. In the description say what changed, which pages, and what you verified, and attach or describe the screenshots for a visible change.

6. Wait for the "Site check" run on the pull request to pass. If it fails, fix the cause; do not merge around it.

7. Stop and ask before merging. Say what will go live.

8. After the merge, wait a minute, then load the changed pages on https://honglab.bio/ and confirm the change is there and nothing else moved. Report what you saw.

#!/bin/sh
set -eu
umask 077

repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
logs="$HOME/Library/Logs/Dooniq"
agents="$HOME/Library/LaunchAgents"
plist="$agents/com.dooniq.image-server.plist"
mkdir -p "$logs" "$agents"
chmod 700 "$logs"
json=$(mktemp /tmp/dooniq-image-agent.XXXXXX)
trap 'rm -f "$json"' EXIT HUP INT TERM
jq -n --arg home "$HOME" --arg repo "$repo" --arg logs "$logs" '{
  Label:"com.dooniq.image-server",
  ProgramArguments:["/usr/bin/caffeinate","-i","/bin/sh",($repo+"/scripts/run-local-image-server-mac.sh")],
  EnvironmentVariables:{HOME:$home,PATH:"/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"},
  WorkingDirectory:$repo,
  RunAtLoad:true,
  KeepAlive:{SuccessfulExit:false},
  ThrottleInterval:30,
  StandardOutPath:($logs+"/image-server.log"),
  StandardErrorPath:($logs+"/image-server.log")
}' > "$json"
osascript -l JavaScript -e '
ObjC.import("Foundation");
function run(args) {
  const text = $.NSString.stringWithContentsOfFileEncodingError(args[0], $.NSUTF8StringEncoding, null).js;
  const configuration = ObjC.wrap(JSON.parse(text));
  if ($.NSFileManager.defaultManager.fileExistsAtPath(args[1])) {
    const existing = $.NSDictionary.dictionaryWithContentsOfFile(args[1]);
    if (existing && existing.isEqualToDictionary(configuration)) return "Existing matching agent retained";
    throw new Error("Existing agent differs; review it before replacement");
  }
  if (!configuration.writeToFileAtomically(args[1], true)) throw new Error("Could not write image-server agent");
  return "Image-server agent prepared";
}' "$json" "$plist"
chmod 600 "$plist"
plutil -lint "$plist"
printf 'Prepared agent: %s\n' "$plist"
echo 'Activate only after stopping the temporary benchmark server.'
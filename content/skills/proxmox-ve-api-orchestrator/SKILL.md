---
name: proxmox-ve-api-orchestrator
description: "Operate Proxmox VE virtual machines and containers through the API: inspect, clone from a template with cloud-init, start, stop, resize, snapshot, back up, restore and migrate, and follow every task to its real result. Use when the user wants something checked or changed on a Proxmox server or cluster."
---

# Proxmox VE through the API

Look first, say what will change, change it, then check the result. A call that returns has only started a task: the work is done when the task ends with `OK`.

## 1. Connect

This needs `curl` and `jq`. Ask the user to set these in the shell that you use. Never ask for the token in the chat, and never print it.

```bash
export PVE_URL="https://pve.example.lan:8006"
export PVE_TOKEN='automation@pve!agent=<secret>'
export PVE_CA="$HOME/pve-root-ca.pem"
```

`PVE_CA` is the cluster's own certificate, `/etc/pve/pve-root-ca.pem` on any of its nodes. Leave it out if the server has a public certificate. Do not turn certificate checks off: the token would go to whoever answers.

Load these two functions in every shell that you use:

```bash
# pve GET|POST|PUT|DELETE /path [--data-urlencode name=value ...]
pve() {
  local method=$1 call=$2 body
  shift 2
  [ "$method" = GET ] && set -- --get "$@"
  [ -n "${PVE_CA:-}" ] && set -- --cacert "$PVE_CA" "$@"
  body=$(printf 'header = "Authorization: PVEAPIToken=%s"\n' "$PVE_TOKEN" |
    curl -sS --config - --request "$method" --write-out '\n%{http_code}' "$@" "$PVE_URL/api2/json$call") || return 1
  case ${body##*$'\n'} in
    2*) jq '.data' <<<"${body%$'\n'*}" ;;
    *) printf 'HTTP %s: %s\n' "${body##*$'\n'}" "${body%$'\n'*}" >&2; return 1 ;;
  esac
}

# Follow a task to its end. Fails, with the log, unless it ended well.
pve_wait() {
  local upid=$1 node task result
  node=$(cut -d: -f2 <<<"$upid")
  while task=$(pve GET "/nodes/$node/tasks/$upid/status") || return 1; do
    [ "$(jq -r .status <<<"$task")" = stopped ] && break
    sleep 2
  done
  result=$(jq -r .exitstatus <<<"$task")
  echo "$result"
  case $result in
    OK) ;;
    *) pve GET "/nodes/$node/tasks/$upid/log" --data limit=200 | jq -r '.[].t' >&2; [[ $result == WARNINGS* ]] ;;
  esac
}
```

Check the connection, and what the token may do:

```bash
pve GET /version
pve GET /access/permissions
```

On a Proxmox host itself, `pvesh get /version` and so on take the same paths without a token.

### If there is no token yet

Give the user these commands to run on a Proxmox host. They let the agent read everything and manage guests, and nothing else. A token has only the rights that both it and its user have, so both need each role.

```bash
pveum user add automation@pve
pveum user token add automation@pve agent --privsep 1
for who in '--users automation@pve' '--tokens automation@pve!agent'; do
  pveum acl modify / $who --roles PVEAuditor
  pveum acl modify /vms $who --roles PVEVMAdmin
  pveum acl modify /storage $who --roles PVEDatastoreUser
  pveum acl modify /sdn/zones $who --roles PVESDNUser
done
```

If the user only wants to look, the `PVEAuditor` line is enough. `/pool/<name>` in place of `/vms` limits the agent to one pool.

## 2. Look

```bash
pve GET /cluster/resources --data type=vm | jq -r '.[] | [.vmid, .type, .name, .status, .node, (if .template == 1 then "template" else "" end)] | @tsv'
pve GET /cluster/resources --data type=storage | jq -r '.[] | [.node, .storage, .status, ((.maxdisk - .disk) / 1e9 | floor | tostring) + " GB free"] | @tsv'
```

- Find a guest by its name in this list, and use the `node`, `type` and `vmid` it shows. `type` is `qemu` for a virtual machine and `lxc` for a container, and it is part of the path: `/nodes/<node>/<type>/<vmid>`.
- If two guests share a name, ask which one.
- Read the current settings before you change them: `pve GET /nodes/pve1/qemu/101/config`.
- `pve GET /cluster/ha/resources` lists guests under high availability. The cluster starts or moves those by itself, so tell the user before you stop one.

## 3. Say what will change

Show the guest's name, number and node, the action, and how to undo it. Then wait for a clear yes before you:

- delete a guest, a disk, a snapshot or a backup
- roll back a snapshot: everything since then is lost
- restore over an existing guest
- stop a guest hard with `status/stop`, or move a running one
- change more than one guest

Offer a snapshot or a backup first when a change cannot be undone.

## 4. Change

Replace the node, the numbers and the names in these examples. Each one waits for its task.

**Clone a cloud-init template.** Proxmox wants the SSH key encoded once by you and once by the request:

```bash
id=$(pve GET /cluster/nextid | jq -r .)
pve_wait "$(pve POST /nodes/pve1/qemu/9000/clone --data newid="$id" --data name=web-1 --data full=1 --data storage=local-zfs | jq -r .)"
key=$(jq -Rr '@uri' <"$HOME/.ssh/id_ed25519.pub")
pve_wait "$(pve POST "/nodes/pve1/qemu/$id/config" --data cores=2 --data memory=4096 --data ciuser=admin --data-urlencode "sshkeys=$key" --data-urlencode ipconfig0=ip=dhcp | jq -r .)"
```

**Grow a disk.** It cannot shrink again, and the system inside still has to use the new space:

```bash
pve_wait "$(pve PUT "/nodes/pve1/qemu/101/resize" --data disk=scsi0 --data-urlencode size=+20G | jq -r .)"
```

**Start, and shut down.** A shutdown asks the system inside. Without an answer it fails after the timeout, and the guest keeps running:

```bash
pve_wait "$(pve POST /nodes/pve1/qemu/101/status/start | jq -r .)"
pve_wait "$(pve POST /nodes/pve1/qemu/101/status/shutdown --data timeout=120 | jq -r .)"
```

**Snapshot, and roll back:**

```bash
pve_wait "$(pve POST /nodes/pve1/qemu/101/snapshot --data snapname=before-upgrade | jq -r .)"
pve_wait "$(pve POST /nodes/pve1/qemu/101/snapshot/before-upgrade/rollback | jq -r .)"
```

**Back up.** `remove=0` keeps the older backups. The default deletes them by the storage's retention rules:

```bash
pve_wait "$(pve POST /nodes/pve1/vzdump --data vmid=101 --data storage=backup --data mode=snapshot --data compress=zstd --data remove=0 | jq -r .)"
pve GET /nodes/pve1/storage/backup/content --data content=backup --data vmid=101 | jq -r '.[] | [.volid, (.ctime | todate)] | @tsv'
```

**Restore to a new guest**, which leaves the old one alone. `unique=1` gives a virtual machine new network addresses, so that both can run:

```bash
id=$(pve GET /cluster/nextid | jq -r .)
pve_wait "$(pve POST /nodes/pve1/qemu --data vmid="$id" --data-urlencode archive=backup:backup/vzdump-qemu-101-2026_12_20-02_00_00.vma.zst --data storage=local-zfs --data unique=1 | jq -r .)"
```

For a container, post to `/nodes/pve1/lxc` with the archive as `ostemplate`, and `restore=1`.

**Migrate.** Ask for the obstacles first:

```bash
pve GET /nodes/pve1/qemu/101/migrate --data target=pve2
pve_wait "$(pve POST /nodes/pve1/qemu/101/migrate --data target=pve2 --data online=1 | jq -r .)"
```

Add `--data with-local-disks=1` when the first call lists local disks. A running container cannot move live: it restarts with `restart=1` in place of `online=1`.

For anything else, look the call up in the [API viewer](https://pve.proxmox.com/pve-docs/api-viewer/) instead of guessing a parameter.

## 5. Check, and report

A task that ended with `OK` did its own job. Now check what the user wanted:

```bash
pve GET /nodes/pve1/qemu/101/status/current | jq '{name, status, uptime, lock}'
pve GET /nodes/pve1/qemu/101/agent/network-get-interfaces | jq -r '.result[]."ip-addresses"[]?."ip-address"'
```

The second needs the guest agent inside the machine. Report the guest, what changed, the evidence, and how to undo it.

## If it fails

| You see                                   | What it means                                                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `HTTP 401`                                | The token is wrong, expired or deleted                                                                     |
| `HTTP 403` with `Permission check failed` | The message names the path and the right. Give the user the `pveum acl modify` line that adds it, for both |
| `HTTP 400` with `errors`                  | A parameter is wrong. `errors` names it                                                                    |
| `HTTP 595`                                | The node does not answer. Check `pve GET /cluster/status`                                                  |
| `VM is locked (backup)` or similar        | Another task holds it. Wait for that task. Never unlock it without the user                                |
| `can't lock file ... got timeout`         | Two tasks on one guest. Run them one after the other                                                       |
| A certificate error                       | `PVE_CA` is missing or belongs to another cluster                                                          |

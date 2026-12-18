<# Preparation only by default. -Action Create -Apply provisions isolated staging.
   No production VM, network, key, disk or configuration is modified.
   Secret version must already contain a NEW staging keeper; never a live key. #>
[CmdletBinding()]
param(
 [ValidateSet('Plan','Create','CreateVm','Cleanup')][string]$Action='Plan',
 [ValidatePattern('^claoo-ciphex-v7$')][string]$Project='claoo-ciphex-v7',
 [ValidatePattern('^ciphex-staging-[a-z0-9-]{1,15}$')][string]$Name='ciphex-staging-release',
 [Parameter(Mandatory=$true)][ValidatePattern('^ciphex-staging-[a-zA-Z0-9_-]+$')][string]$SecretName,
 [Parameter(Mandatory=$true)][ValidateRange(1,2147483647)][int]$SecretVersion,
 [ValidatePattern('^debian-12-bookworm-v[0-9]+$')][string]$DebianImage='',
 [switch]$Apply
)
$ErrorActionPreference='Stop'
if($Apply -and $Action -eq 'Plan'){throw 'Choose Create or Cleanup explicitly.'}
if($Apply -and $Action -in @('Create','CreateVm') -and -not $DebianImage){throw 'Resolve and review an official Debian 12 image; pass its exact name with -DebianImage.'}
$zone='us-central1-a'; $region='us-central1'
$network="$Name-net"; $subnet="$Name-subnet"; $tag="$Name-only"
$sa="$Name@$Project.iam.gserviceaccount.com"
$member="serviceAccount:$sa"
$image='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:42906fc42c6a00c4437014302a62a78afb2ef8cc897a4e667fdc6e1fab4e2af6'
$gcloud=Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
function Invoke-Stage([string[]]$Arguments){
 if(-not $Apply){Write-Output ($Arguments|ConvertTo-Json -Compress);return}
 & $gcloud @Arguments
 if($LASTEXITCODE -ne 0){throw "Staging command failed: $($Arguments[0..1] -join ' '). Do not retry blindly; inspect named staging resources."}
}
if($Action -eq 'Cleanup'){
 # Delete only the explicit staging instance and its auto-deleted staging boot disk.
 Invoke-Stage @('compute','instances','delete',$Name,"--zone=$zone","--project=$Project",'--quiet')
 Invoke-Stage @('compute','firewall-rules','delete',"$Name-iap","$Name-deny","--project=$Project",'--quiet')
 Invoke-Stage @('compute','networks','subnets','delete',$subnet,"--region=$region","--project=$Project",'--quiet')
 Invoke-Stage @('compute','networks','delete',$network,"--project=$Project",'--quiet')
 Invoke-Stage @('artifacts','repositories','remove-iam-policy-binding','ciphex',"--location=$region","--project=$Project","--member=$member",'--role=roles/artifactregistry.reader')
 Invoke-Stage @('secrets','remove-iam-policy-binding',$SecretName,"--project=$Project","--member=$member",'--role=roles/secretmanager.secretAccessor')
 Invoke-Stage @('iam','service-accounts','delete',$sa,"--project=$Project",'--quiet')
 Write-Output 'Staging secret/version and test-chain contracts are intentionally retained. Revoke/delete separately only after funds and evidence are handled.'
 return
}
# CreateVm resumes ONLY a reviewed partial creation, after exact read-only checks.
if($Action -eq 'CreateVm'){
 if($Apply){
  function Read-Stage([string[]]$Arguments){
   $raw=& $gcloud @Arguments '--format=json'
   if($LASTEXITCODE -ne 0){throw 'Staging precondition query failed; no VM will be created.'}
   return (($raw -join "`n") | ConvertFrom-Json)
  }
  function Require-Stage($Condition,[string]$Message){if(-not $Condition){throw "Staging precondition failed: $Message"}}
  $networkSuffix="/projects/$Project/global/networks/$network"
  $net=Read-Stage @('compute','networks','describe',$network,"--project=$Project")
  Require-Stage ($net.name -eq $network -and $net.selfLink.EndsWith($networkSuffix) -and -not $net.autoCreateSubnetworks) 'dedicated custom VPC'
  $sub=Read-Stage @('compute','networks','subnets','describe',$subnet,"--region=$region","--project=$Project")
  Require-Stage ($sub.name -eq $subnet -and $sub.network.EndsWith($networkSuffix) -and $sub.ipCidrRange -eq '10.247.62.0/24' -and $sub.region.EndsWith("/regions/$region")) 'staging subnet/CIDR'
  $account=Read-Stage @('iam','service-accounts','describe',$sa,"--project=$Project")
  Require-Stage ($account.email -eq $sa -and $account.projectId -eq $Project -and -not $account.disabled -and $account.displayName -eq 'cipheX isolated staging only') 'dedicated staging service account'
  $repoPolicy=Read-Stage @('artifacts','repositories','get-iam-policy','ciphex',"--location=$region","--project=$Project")
  Require-Stage (@($repoPolicy.bindings | Where-Object {$_.role -eq 'roles/artifactregistry.reader' -and $member -in $_.members}).Count -eq 1) 'repository reader binding'
  $secretPolicy=Read-Stage @('secrets','get-iam-policy',$SecretName,"--project=$Project")
  Require-Stage (@($secretPolicy.bindings | Where-Object {$_.role -eq 'roles/secretmanager.secretAccessor' -and $member -in $_.members}).Count -eq 1) 'new staging-secret binding'
  $version=Read-Stage @('secrets','versions','describe',[string]$SecretVersion,"--secret=$SecretName","--project=$Project")
  Require-Stage ($version.state -eq 'ENABLED') 'enabled staging secret version'
  $rules=@(Read-Stage @('compute','firewall-rules','list',"--project=$Project")) | Where-Object {$_.network.EndsWith($networkSuffix)}
  Require-Stage (@($rules).Count -eq 2) 'exactly the two reviewed VPC firewall rules'
  $iap=$rules | Where-Object {$_.name -eq "$Name-iap"}
  $deny=$rules | Where-Object {$_.name -eq "$Name-deny"}
  Require-Stage ($iap -and $iap.direction -eq 'INGRESS' -and $iap.priority -eq 100 -and -not $iap.disabled -and @($iap.targetTags).Count -eq 1 -and $iap.targetTags[0] -eq $tag -and @($iap.sourceRanges).Count -eq 1 -and $iap.sourceRanges[0] -eq '35.235.240.0/20' -and @($iap.allowed).Count -eq 1 -and $iap.allowed[0].IPProtocol -eq 'tcp' -and @($iap.allowed[0].ports).Count -eq 1 -and $iap.allowed[0].ports[0] -eq '22') 'IAP-only SSH rule'
  Require-Stage ($deny -and $deny.direction -eq 'INGRESS' -and $deny.priority -eq 101 -and -not $deny.disabled -and @($deny.targetTags).Count -eq 1 -and $deny.targetTags[0] -eq $tag -and @($deny.sourceRanges).Count -eq 1 -and $deny.sourceRanges[0] -eq '0.0.0.0/0' -and @($deny.denied).Count -eq 1 -and $deny.denied[0].IPProtocol -eq 'all') 'deny-all remaining ingress rule'
  $instances=@(Read-Stage @('compute','instances','list',"--filter=name=$Name","--project=$Project"))
  Require-Stage ($instances.Count -eq 0) 'VM must not already exist'
  Write-Output 'STAGING_PRECONDITIONS_VERIFIED: VM-only creation; existing infrastructure unchanged'
 }else{Write-Output 'Plan: CreateVm verifies exact VPC/subnet/SA/resource IAM/secret-version/firewall definitions and absent VM before any write.'}
}else{
# Fail closed on pre-existing names: do not adopt or modify arbitrary existing VMs.
Invoke-Stage @('iam','service-accounts','create',$Name,"--project=$Project",'--display-name=cipheX isolated staging only')
Invoke-Stage @('artifacts','repositories','add-iam-policy-binding','ciphex',"--location=$region","--project=$Project","--member=$member",'--role=roles/artifactregistry.reader')
Invoke-Stage @('secrets','add-iam-policy-binding',$SecretName,"--project=$Project","--member=$member",'--role=roles/secretmanager.secretAccessor')
Invoke-Stage @('compute','networks','create',$network,'--subnet-mode=custom',"--project=$Project")
Invoke-Stage @('compute','networks','subnets','create',$subnet,"--network=$network",'--range=10.247.62.0/24',"--region=$region","--project=$Project")
Invoke-Stage @('compute','firewall-rules','create',"$Name-iap","--network=$network",'--direction=INGRESS','--priority=100','--allow=tcp:22','--source-ranges=35.235.240.0/20',"--target-tags=$tag","--project=$Project")
Invoke-Stage @('compute','firewall-rules','create',"$Name-deny","--network=$network",'--direction=INGRESS','--priority=101','--action=DENY','--rules=all','--source-ranges=0.0.0.0/0',"--target-tags=$tag","--project=$Project")
}
# Single-quoted bootstrap: no PowerShell expansion of shell variables or tokens.
$bootstrap=@'
#!/bin/bash
set -euo pipefail
set +x
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl python3
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
test "$VERSION_CODENAME" = bookworm
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian bookworm stable\n' "$(dpkg --print-architecture)" > /etc/apt/sources.list.d/docker.list
apt-get update -qq
apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
umask 077
install -m 0700 -d /run/ciphex-staging
python3 - <<'PY'
import base64,json,os,urllib.request,subprocess
req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',headers={'Metadata-Flavor':'Google'})
token=json.load(urllib.request.urlopen(req))['access_token']
subprocess.run(['docker','login','-u','oauth2accesstoken','--password-stdin','https://us-central1-docker.pkg.dev'],input=token.encode(),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
try: subprocess.run(['docker','pull','__IMAGE__'],check=True)
finally: subprocess.run(['docker','logout','https://us-central1-docker.pkg.dev'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
req=urllib.request.Request('https://secretmanager.googleapis.com/v1/projects/__PROJECT__/secrets/__SECRET__/versions/__VERSION__:access',headers={'Authorization':'Bearer '+token})
data=base64.b64decode(json.load(urllib.request.urlopen(req))['payload']['data']).strip()
if len(data)!=66 or not data.startswith(b'0x'): raise RuntimeError('Invalid staging key format')
try: int(data[2:],16)
except ValueError: raise RuntimeError('Invalid staging key encoding') from None
path='/run/ciphex-staging/keeper'
with open(path,'wb') as out: out.write(data+b'\n')
os.chmod(path,0o400);os.chown(path,1000,1000)
PY
install -d -m 0700 -o 1000 -g 1000 /var/lib/ciphex-staging /var/lib/ciphex-staging/matches /var/lib/ciphex-staging/secrets
echo 'STAGING_BOOTSTRAP_READY: pinned image pulled; private staging key loaded; app not started'
'@
$bootstrap=$bootstrap.Replace('__IMAGE__',$image).Replace('__PROJECT__',$Project).Replace('__SECRET__',$SecretName).Replace('__VERSION__',[string]$SecretVersion)
$startupPath=Join-Path ([System.IO.Path]::GetTempPath()) ("ciphex-staging-"+[guid]::NewGuid().ToString('N')+'.sh')
try{
 if($Apply){[System.IO.File]::WriteAllText($startupPath,$bootstrap.Replace("`r`n","`n"),[System.Text.UTF8Encoding]::new($false))}
 Invoke-Stage @('compute','instances','create',$Name,"--project=$Project","--zone=$zone",'--machine-type=e2-small','--boot-disk-size=20GB','--boot-disk-type=pd-standard','--boot-disk-auto-delete','--image-project=debian-cloud',"--image=$DebianImage","--network=$network","--subnet=$subnet",'--stack-type=IPV4_ONLY',"--tags=$tag","--service-account=$sa",'--scopes=cloud-platform','--shielded-secure-boot','--shielded-vtpm','--shielded-integrity-monitoring',"--labels=app=ciphex,purpose=staging,release=rc-3d18cc0270eb7a49",'--metadata=block-project-ssh-keys=TRUE,enable-oslogin=TRUE',"--metadata-from-file=startup-script=$startupPath",'--max-run-duration=24h','--instance-termination-action=STOP')
}finally{if($Apply -and (Test-Path -LiteralPath $startupPath)){Remove-Item -LiteralPath $startupPath}}
Write-Output "Tunnel after starting app on loopback only: gcloud compute ssh $Name --project=$Project --zone=$zone --tunnel-through-iap -- -N -L 18882:127.0.0.1:18869"
Write-Output 'No application container was started. Do not mount live state or live keeper. Review effective firewall policy and staging key identity before funding or starting tests.'

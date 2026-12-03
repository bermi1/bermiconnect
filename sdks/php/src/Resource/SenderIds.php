<?php
declare(strict_types=1);

namespace BermiTechs\BermiConnect\Resource;

use BermiTechs\BermiConnect\BermiConnect;

final class SenderIds
{
    public function __construct(private readonly BermiConnect $client) {}

    /**
     * Ask for your own sender name (3-11 characters). It starts "pending" until approved.
     * @param array{name:string, purpose?:string, sample_message?:string} $params
     * @return array<string,mixed>
     */
    public function request(array $params): array
    {
        return $this->client->request('POST', '/sender-ids', $params)['data'];
    }

    /** @return list<array<string,mixed>> */
    public function list(?string $status = null): array
    {
        return $this->client->request('GET', '/sender-ids', null, ['status' => $status])['data'];
    }

    /** @return array<string,mixed> */
    public function get(string $id): array
    {
        return $this->client->request('GET', '/sender-ids/' . rawurlencode($id))['data'];
    }
}

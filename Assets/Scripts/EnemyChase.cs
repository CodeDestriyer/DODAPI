using UnityEngine;
using UnityEngine.AI; // навигация по NavMesh

// Враг с «мозгом»: идёт к игроку по навигационной сетке (NavMesh),
// обходя препятствия и учитывая рельеф. Требует NavMeshAgent.
// Игрок ищется по тегу "Player".
[RequireComponent(typeof(NavMeshAgent))]
public class EnemyChase : MonoBehaviour
{
    public float repathRate = 0.2f; // как часто пересчитывать путь (сек)

    private Transform player;
    private NavMeshAgent agent;
    private float nextRepath;

    void Start()
    {
        agent = GetComponent<NavMeshAgent>();

        GameObject p = GameObject.FindGameObjectWithTag("Player");
        if (p != null)
            player = p.transform;
        else
            Debug.LogWarning("EnemyChase: не найден объект с тегом Player");
    }

    void Update()
    {
        // Ждём, пока агент реально «встал» на навигационную сетку.
        if (player == null || agent == null || !agent.isOnNavMesh) return;

        // Пересчитываем маршрут к игроку не каждый кадр, а по таймеру.
        if (Time.time >= nextRepath)
        {
            nextRepath = Time.time + repathRate;
            agent.SetDestination(player.position);
        }
    }
}
